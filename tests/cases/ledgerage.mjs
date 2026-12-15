// Rules in scripts/check-ledger-age.mjs (read dates older than the limit are reported; exit 1 when any are).
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const S = 'scripts/check-ledger-age.mjs';
export const ledgerage = {
  name: 'ledger-age',
  async run({ run, expectRun }) {
    const dir = (files) => { const d = mkdtempSync(join(tmpdir(), 'pf-age-')); for (const [n, v] of Object.entries(files)) writeFileSync(join(d, n), typeof v === 'string' ? v : JSON.stringify(v)); return d; };
    const go = (files, extra = []) => run(S, ['--dir', dir(files), '--today', '2026-12-10', ...extra]);
    expectRun('entries read within 30 days pass', go({ 'a.json': { plans: [{ checked_on: '2026-11-20', s: [{ date: '2026-12-09' }] }] } }), { code: 0, includes: ['OK: every dated entry'] });
    expectRun('exactly 30 days old passes', go({ 'a.json': { s: [{ date: '2026-11-10' }] } }), { code: 0 });
    expectRun('31 days old fails', go({ 'a.json': { s: [{ date: '2026-11-09' }] } }), { code: 1, includes: ['STALE: 1 dated entries', '| a.json | 1 | 1 |'] });
    expectRun('checked_on is read as well as date', go({ 'a.json': { plans: [{ checked_on: '2026-01-01' }] } }), { code: 1, includes: ['STALE: 1'] });
    expectRun('only the old entry in a file is counted', go({ 'a.json': { s: [{ date: '2026-12-09' }, { date: '2026-01-01' }] } }), { code: 1, includes: ['| a.json | 2 | 1 |'] });
    expectRun('limit can be changed', go({ 'a.json': { s: [{ date: '2026-12-01' }] } }, ['--max-days', '5']), { code: 1, includes: ['limit 5 days'] });
    expectRun('non-date strings and other keys are ignored', go({ 'a.json': { updated: '2020-01-01', date: 'n/a', s: [{ date: '2026-12-09' }] } }), { code: 0 });
    expectRun('change_log dates are history, not reads, and are skipped', go({ 'a.json': { plans: [{ checked_on: '2026-12-09', change_log: [{ date: '2026-01-01' }] }], change_log: [{ date: '2026-01-01' }] } }), { code: 0, includes: ['| a.json | 1 | 0 |'] });
    expectRun('a stale read next to a change_log still fails', go({ 'a.json': { plans: [{ checked_on: '2026-01-01', change_log: [{ date: '2026-12-09' }] }] } }), { code: 1, includes: ['STALE: 1', '| a.json | 1 | 1 |'] });
    expectRun('invalid JSON fails loudly', go({ 'a.json': '{ nope' }), { code: 2, includes: ['not valid JSON'] });
  },
};
