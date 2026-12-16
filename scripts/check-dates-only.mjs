// "Dates only" test for the ledger-dates pull request (Plan 213ic-8, Oded's D2, 2026-12-16). Read-only.
// Compares the checkout with a base commit and passes only when: every changed file is data/*.json, and inside
// those files the only differences are read dates ("date" / "checked_on", never inside a change_log) that moved
// forward to a real date not after today. Any other change (a price, a quote, a URL, a key, formatting, another
// file) fails. Usage: node scripts/check-dates-only.mjs --base <git ref> [--today YYYY-MM-DD]
import { readFileSync, existsSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseArgs } from './lib/site.mjs';
import { datesOnlyProblems } from './lib/ledger-dates.mjs';

const A = parseArgs(process.argv.slice(2), {});
if (typeof A.base !== 'string') { console.error('--base <git ref> is required'); process.exit(2); }
const today = typeof A.today === 'string' ? A.today : new Date().toISOString().slice(0, 10);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
let base, changed;
try {
  try { base = git('merge-base', A.base, 'HEAD').trim(); } catch { base = git('rev-parse', A.base).trim(); }
  changed = git('diff', '--name-status', '--no-renames', base).split('\n').filter(Boolean).map((l) => l.split('\t'));
} catch (e) { console.error(`git failed: ${String(e.message || e).split('\n')[0]}`); process.exit(2); }

const bad = [];
let moved = 0, files = 0;
for (const [status, file] of changed) {
  if (!/^data\/[^/]+\.json$/.test(file) || file.endsWith('.schema.json')) { bad.push(`${file}: not a data file (only data/*.json may change)`); continue; }
  if (status !== 'M' || !existsSync(file)) { bad.push(`${file}: added or removed (only edits are allowed)`); continue; }
  const problems = datesOnlyProblems(git('show', `${base}:${file}`), readFileSync(file, 'utf8'), today);
  for (const p of problems) bad.push(`${file}${p.startsWith('.') || p.startsWith('[') ? '' : ': '}${p}`);
  moved += problems.moved || 0; files++;
}
const out = bad.length
  ? `DATES ONLY: FAIL (${bad.length} problems against ${base.slice(0, 7)})\n` + bad.slice(0, 40).map((b) => `- ${b}`).join('\n')
  : `DATES ONLY: PASS. ${moved} read dates moved forward in ${files} data files against ${base.slice(0, 7)}; nothing else changed.`;
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
process.exit(bad.length ? 1 : 0);
