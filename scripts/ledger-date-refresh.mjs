// Ledger date refresh (Plan 213ic-8, Oded's D2, 2026-12-16). Code only, no model.
// Re-reads the source page of every stored quote whose read date is at least --min-age-days old and moves that date
// to today ONLY when every quote that shares the date is on its page word for word right now (spaces ignored, case
// kept). A plan's checked_on then follows the oldest date left under that plan. Nothing else in data/ is touched:
// the 10 date characters are replaced in place, and the script re-checks its own output with the "dates only" test
// before it writes. Quotes that changed, pages that are gone or blocked, images, screenshots and hand calculations
// are left alone: their dates stay old until a person re-reads them in a chat (fact-checker rulebook, section 7).
// The page reader is scripts/lib/page-reader.mjs (shared with scripts/factcheck-prepass.mjs): one page load per host
// at a time, >= --gap-ms between loads, robots.txt respected for its own token, user agent names itself, a bot check
// is never worked around. pickupfinch-ops scripts/ledger-match.mjs keeps its own copy of the reader; the test
// tests/cases/readerdrift.mjs fails when this one changes without the pinned fingerprint being updated (Plan 213ii-12).
// It never commits, pushes or merges; the workflow does the branch and the pull request, a chat does the merge.
//
// Usage: node scripts/ledger-date-refresh.mjs [--dir data] [--today YYYY-MM-DD] [--min-age-days 10] [--only file.json]
//        [--limit-pages N] [--gap-ms 2000] [--concurrency 3] [--dry-run] [--report path.md]
//        [--pages-json file]   (tests only: { "<url>": "<page text>" } instead of opening pages)
// Exit 0 = ran (changed or not), 2 = could not run or failed its own check (nothing written).
import { readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from './lib/site.mjs';
import {
  collectRows, pageKey, normalize, strictMatch, scanDates, candidates, decideEdits, applyEdits, datesOnlyProblems,
} from './lib/ledger-dates.mjs';
import { readPages } from './lib/page-reader.mjs';

const A = parseArgs(process.argv.slice(2), { dir: 'data', 'min-age-days': '10', 'gap-ms': '2000', concurrency: '3' });
const today = typeof A.today === 'string' ? A.today : new Date().toISOString().slice(0, 10);
const MIN_AGE = Number(A['min-age-days']);
const GAP_MS = Number(A['gap-ms']);
const CONC = Number(A.concurrency);
if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(MIN_AGE) || MIN_AGE < 0) { console.error('bad --today or --min-age-days'); process.exit(2); }

// ---------- what to re-read ----------
const files = []; // { name, text, dates, rows, cand }
for (const name of readdirSync(A.dir).filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json')).sort()) {
  if (typeof A.only === 'string' && name !== A.only) continue;
  const text = readFileSync(join(A.dir, name), 'utf8');
  let data, dates;
  try { data = JSON.parse(text); dates = scanDates(text); } catch (e) { console.error(`${name}: not valid JSON (${e.message})`); process.exit(2); }
  const rows = collectRows(data, name);
  files.push({ name, text, dates, rows, cand: candidates(rows, dates, today, MIN_AGE) });
}
const pages = new Map(); // pageKey -> url
for (const f of files) for (const rs of f.cand.values()) for (const r of rs) pages.set(pageKey(r.url), pageKey(r.url));
let pageList = [...pages.keys()];
if (A['limit-pages']) pageList = pageList.slice(0, Number(A['limit-pages']));

// ---------- reading ----------
const pageText = new Map(); // pageKey -> { ok, text?, squashed?, reason? }
async function readAll() {
  if (typeof A['pages-json'] === 'string') { // tests only
    const given = JSON.parse(readFileSync(A['pages-json'], 'utf8'));
    for (const u of pageList) pageText.set(u, u in given ? { ok: true, text: given[u] } : { ok: false, reason: 'page not given' });
    return;
  }
  const got = await readPages(pageList, { gapMs: GAP_MS, concurrency: CONC });
  for (const [u, r] of got) pageText.set(u, r);
}

await readAll();
for (const p of pageText.values()) if (p.ok) { p.text = normalize(p.text); p.squashed = p.text.replace(/ /g, ''); }
const matched = (r) => { const p = pageText.get(pageKey(r.url)); return !!(p && p.ok && strictMatch(r.quote, p.text, p.squashed)); };

// ---------- decide, check, write ----------
const lines = [`Ledger date refresh (today ${today}; dates at least ${MIN_AGE} days old are re-read)`, '', '| file | stored dates | re-read | moved to today | checked_on moved | left alone |', '|---|---|---|---|---|---|'];
let movedTotal = 0, leftTotal = 0;
const left = []; // rows that kept their old date after a re-read
const writes = [];
for (const f of files) {
  const edits = decideEdits(f.cand, f.dates, matched, today);
  const co = [...edits.keys()].filter((p) => p.endsWith('.checked_on')).length;
  const kept = [...f.cand.keys()].filter((p) => !edits.has(p));
  for (const p of kept) for (const r of f.cand.get(p)) if (!matched(r)) { const pt = pageText.get(pageKey(r.url)); left.push(`| ${f.name} | ${r.path} | ${r.url} | ${pt ? (pt.ok ? 'quote not on the page word for word' : pt.reason) : 'page not read in this run'} |`); }
  movedTotal += edits.size; leftTotal += kept.length;
  lines.push(`| ${f.name} | ${f.dates.size} | ${f.cand.size} | ${edits.size - co} | ${co} | ${kept.length} |`);
  if (!edits.size) continue;
  const next = applyEdits(f.text, f.dates, edits);
  const problems = datesOnlyProblems(f.text, next, today);
  if (problems.length || problems.moved !== edits.size) { console.error(`${f.name}: own check failed, nothing written: ${problems.join('; ') || `moved ${problems.moved}, planned ${edits.size}`}`); process.exit(2); }
  writes.push([join(A.dir, f.name), next]);
}
lines.push('', `Pages opened: ${pageList.length}. Dates moved: ${movedTotal}. Dates re-read and left alone: ${leftTotal}.`);
lines.push('A moved date means: every quote stored under that date was found word for word on its source page in this run. It does not mean the rest of that page is unchanged, so the fact-checker reads a sample before a chat merges.');
if (left.length) lines.push('', `## Left alone (${left.length} quotes; a person re-reads these in a chat)`, '', '| file | path | url | why |', '|---|---|---|---|', ...left.slice(0, 400), ...(left.length > 400 ? [`| ... | ${left.length - 400} more | | |`] : []));
const out = lines.join('\n') + '\n';
if (!A['dry-run']) for (const [p, t] of writes) writeFileSync(p, t);
if (typeof A.report === 'string') writeFileSync(A.report, out);
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `moved=${A['dry-run'] ? 0 : movedTotal}\n`);
process.exit(0);
