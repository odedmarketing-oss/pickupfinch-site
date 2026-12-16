// Rules in scripts/factcheck-prepass.mjs (Plan 213ie-5): only added or changed quotes are re-read; a quote is MATCH
// only word for word; regulated files and a sample of MATCH rows stay with the checker; the script never fails a run.
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const R = 'scripts/factcheck-prepass.mjs';
export const prepass = {
  name: 'factcheck-prepass',
  async run({ run, expectRun, check }) {
    const src = (quote, date = '2026-12-16', extra = {}) => ({ field: 'price', url: 'https://v.example/pricing', quote, date, method: 'browser_page_text', ...extra });
    const setup = (base, head, pages) => {
      const d = mkdtempSync(join(tmpdir(), 'pf-pp-'));
      for (const [dir, files] of [['base', base], ['data', head]]) {
        mkdirSync(join(d, dir));
        for (const [n, v] of Object.entries(files)) writeFileSync(join(d, dir, n), JSON.stringify(v, null, 2) + '\n');
      }
      writeFileSync(join(d, 'pages.json'), JSON.stringify(pages));
      return d;
    };
    const go = (d) => run(R, ['--dir', join(d, 'data'), '--base-dir', join(d, 'base'), '--pages-json', join(d, 'pages.json'), '--report', join(d, 'r.md')]);
    const PAGE = { 'https://v.example/pricing': 'Starter is $29 per month. Overage is $1.50 per minute. No contract.' };

    // unchanged rows are not re-read; a new matching quote is MATCH; a changed quote that is not there is NOT ON PAGE
    let d = setup(
      { 'a.json': { plans: [{ sources: [src('$29 per month', '2026-12-01'), src('No contract', '2026-12-01')] }] } },
      { 'a.json': { plans: [{ sources: [src('$29 per month', '2026-12-01'), src('No contracts', '2026-12-16'), src('$1.50 per minute')] }] } },
      PAGE,
    );
    let r = go(d);
    expectRun('counts only added or changed quotes', r, { code: 0, includes: ['Stored quotes on this branch: 3. Added or changed: 2. Pages opened: 1.', 'MATCH 1 | NOT ON PAGE 1 | COULD NOT READ 0'] });
    let rep = readFileSync(join(d, 'r.md'), 'utf8');
    check('the changed quote that is not on the page is listed for the checker', /No contracts \| NOT ON PAGE \| yes \|/.test(rep));
    check('the unchanged quote is not in the table', !/\| \$29 per month \|/.test(rep));

    // a re-dated row counts as changed; a case difference is not a match; a new file has no base
    d = setup(
      { 'a.json': { plans: [{ sources: [src('$29 per month', '2026-12-01')] }] } },
      { 'a.json': { plans: [{ sources: [src('$29 per month', '2026-12-16')] }] }, 'b.json': { rows: [src('no contract')] } },
      PAGE,
    );
    r = go(d);
    expectRun('a new date and a new file are re-read; case must match', r, { code: 0, includes: ['Added or changed: 2.', 'MATCH 1 | NOT ON PAGE 1'] });

    // regulated files: MATCH rows still go to the checker
    d = setup({}, { 'legal-proof.json': { rows: [src('No contract')] } }, PAGE);
    r = go(d);
    expectRun('a MATCH on a regulated file stays with the checker', r, { code: 0, includes: ['The checker may take 0 MATCH rows as read', '| MATCH | yes (regulated file) |'] });

    // images, silence cells and unreadable pages are never MATCH
    d = setup({}, { 'a.json': { rows: [src('Logo of X', '2026-12-16', { method: 'logo_image' }), { url: 'https://v.example/pricing', quote: null, date: '2026-12-16' }, src('Hello', '2026-12-16', { url: 'https://w.example/x' })] } }, PAGE);
    r = go(d);
    expectRun('image, silence and unread page', r, { code: 0, includes: ['MATCH 0 | NOT ON PAGE 0 | COULD NOT READ 1 | NOT TEXT 1 | NO QUOTE 1'] });

    // sample: of 30 MATCH rows on a free file, 6 are marked for the checker and 24 may be taken as read
    const many = Array.from({ length: 30 }, (_, i) => src(`line ${i} here`));
    d = setup({}, { 'a.json': { rows: many } }, { 'https://v.example/pricing': many.map((m) => m.quote).join('. ') });
    r = go(d);
    rep = readFileSync(join(d, 'r.md'), 'utf8');
    expectRun('30 matches: 24 taken as read', r, { code: 0, includes: ['MATCH 30', 'The checker may take 24 MATCH rows as read'] });
    check('6 sample rows are marked', (rep.match(/yes \(sample\)/g) || []).length === 6);

    // nothing changed: runs, opens no page
    d = setup({ 'a.json': { rows: [src('No contract')] } }, { 'a.json': { rows: [src('No contract')] } }, {});
    expectRun('no change, no page opened', go(d), { code: 0, includes: ['Added or changed: 0. Pages opened: 0.'] });
  },
};
