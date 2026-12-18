// Ledger age check (Foundation 1.35, T16 decision 2 = A1, Oded 2026-12-10). Reads data/*.json, never edits anything.
// Every quoted source and ledger plan carries a read date ("date" or "checked_on"); a "not stated" cell may carry its own
// "read_on" (Oded's S1, Plan 213im-7), counted the same way once set. A date older than MAX_DAYS means the
// price or quote needs a fresh read (a person re-reads it in the built-in browser in a chat and opens a fact-checked PR).
// This script only counts and lists; it cannot judge whether a vendor page changed. Exit 1 when anything is stale.
// change_log arrays are skipped: their dates record when a change was seen, not a read, so they can never be re-read
// (Oded A1, 2026-12-15, Plan 213hs-6).
// MAX_DAYS = 30 [Rule of thumb]. Usage: node scripts/check-ledger-age.mjs [--max-days 30] [--today YYYY-MM-DD] [--dir data]
import { readdirSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from './lib/site.mjs';

const args = parseArgs(process.argv.slice(2), { 'max-days': '30', dir: 'data' });
const MAX = Number(args['max-days']);
const today = args.today ? Date.parse(args.today + 'T00:00:00Z') : Date.UTC(...(() => { const d = new Date(); return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()]; })());
if (!Number.isFinite(MAX) || !Number.isFinite(today)) { console.error('bad --max-days or --today'); process.exit(2); }

const DATE_KEYS = new Set(['date', 'checked_on', 'read_on']); // read_on = a 'not stated' cell's own read date (Plan 213im-7)
const SKIP_KEYS = new Set(['change_log']); // history, not reads (Oded A1, 2026-12-15)
const found = []; // { file, path, date, age }
function walk(node, file, path) {
  if (Array.isArray(node)) node.forEach((v, i) => walk(v, file, `${path}[${i}]`));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (SKIP_KEYS.has(k)) continue;
      if (DATE_KEYS.has(k) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const t = Date.parse(v + 'T00:00:00Z');
        if (Number.isFinite(t)) found.push({ file, path: `${path}.${k}`, date: v, age: Math.round((today - t) / 86400000) });
      } else walk(v, file, `${path}.${k}`);
    }
  }
}
for (const f of readdirSync(args.dir).filter((n) => n.endsWith('.json')).sort()) {
  try { walk(JSON.parse(readFileSync(join(args.dir, f), 'utf8')), f, ''); } catch (e) { console.error(`${f}: not valid JSON (${e.message})`); process.exit(2); }
}
const byFile = new Map();
for (const r of found) {
  const e = byFile.get(r.file) || { n: 0, stale: 0, oldest: r };
  e.n++; if (r.age > MAX) e.stale++; if (r.age > e.oldest.age) e.oldest = r;
  byFile.set(r.file, e);
}
const lines = [`Ledger age (today ${new Date(today).toISOString().slice(0, 10)}, limit ${MAX} days)`, '', '| file | dated entries | older than limit | oldest read |', '|---|---|---|---|'];
let staleTotal = 0;
for (const [f, e] of byFile) { staleTotal += e.stale; lines.push(`| ${f} | ${e.n} | ${e.stale} | ${e.oldest.date} (${e.oldest.age} days) |`); }
lines.push('', staleTotal ? `STALE: ${staleTotal} dated entries are older than ${MAX} days. Re-read them (built-in browser, in a chat) and open a fact-checked PR.` : `OK: every dated entry was read within ${MAX} days.`);
const out = lines.join('\n');
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
process.exit(staleTotal ? 1 : 0);
