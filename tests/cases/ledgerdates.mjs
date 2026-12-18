// Rules in scripts/ledger-date-refresh.mjs and scripts/check-dates-only.mjs (Plan 213ic-8): a read date moves only
// when every quote stored under it is on its page word for word; nothing but read dates may change.
import { writeFileSync, readFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { scanDates, datesOnlyProblems } from '../../scripts/lib/ledger-dates.mjs';
const R = 'scripts/ledger-date-refresh.mjs';
const C = 'scripts/check-dates-only.mjs';
const T = '2027-01-05';
export const ledgerdates = {
  name: 'ledger-dates',
  async run({ run, expectRun, check }) {
    check('the code date refresh never sets a silence read_on (S1, Plan 213im-7)', scanDates('{"a":{"status":"not_stated","read_on":"2026-12-01"}}').size === 0);
    const setup = (data, pages) => {
      const d = mkdtempSync(join(tmpdir(), 'pf-ld-'));
      mkdirSync(join(d, 'data'));
      const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n';
      writeFileSync(join(d, 'data', 'a.json'), text);
      writeFileSync(join(d, 'pages.json'), JSON.stringify(pages));
      return { d, text, after: () => readFileSync(join(d, 'data', 'a.json'), 'utf8') };
    };
    const go = (s, extra = []) => run(R, ['--dir', join(s.d, 'data'), '--today', T, '--pages-json', join(s.d, 'pages.json'), ...extra]);
    const src = (quote, date, extra = {}) => ({ field: 'price', url: 'https://v.example/pricing', quote, date, method: 'browser_page_text', ...extra });

    let s = setup({ plans: [{ price: 29, checked_on: '2026-12-15', change_log: [{ date: '2026-11-01', quote: 'old', url: 'https://v.example/pricing' }], sources: [src('$29 per month', '2026-12-15'), src('No setup fee', '2026-12-15')] }] }, { 'https://v.example/pricing': 'Plans: $ 29 per month. No setup fee.' });
    expectRun('matching quotes move their dates', go(s), { code: 0, includes: ['Dates moved: 3'] });
    let j = JSON.parse(s.after());
    check('both source dates and the plan checked_on are today', j.plans[0].sources.every((x) => x.date === T) && j.plans[0].checked_on === T);
    check('change_log date and every other value are untouched', j.plans[0].change_log[0].date === '2026-11-01' && j.plans[0].price === 29 && s.after().length === s.text.length);
    check('the result passes the dates-only test', datesOnlyProblems(s.text, s.after(), T).length === 0);

    s = setup({ plans: [{ checked_on: '2026-12-15', sources: [src('$29 per month', '2026-12-15'), src('No setup fee', '2026-12-14')] }] }, { 'https://v.example/pricing': 'Plans: $35 per month. No setup fee.' });
    expectRun('a changed price keeps its old date', go(s), { code: 0, includes: ['Dates moved: 1', 'quote not on the page word for word'] });
    j = JSON.parse(s.after());
    check('only the matching source moved; checked_on stays at the oldest source', j.plans[0].sources[0].date === '2026-12-15' && j.plans[0].sources[1].date === T && j.plans[0].checked_on === '2026-12-15');

    s = setup({ s: [src('$29 Per Month', '2026-12-15')] }, { 'https://v.example/pricing': '$29 per month' });
    expectRun('a case difference is not a match', go(s), { code: 0, includes: ['Dates moved: 0'] });
    check('file is byte for byte the same', s.after() === s.text);

    s = setup({ s: [{ field: 'x', url: 'https://v.example/pricing', quotes: ['$29 per month', 'Cancel anytime'], date: '2026-12-15', method: 'browser_page_text' }] }, { 'https://v.example/pricing': '$29 per month. Cancel with 30 days notice.' });
    expectRun('a shared date moves only if every quote under it matches', go(s), { code: 0, includes: ['Dates moved: 0'] });

    s = setup({ s: [src('logo.png', '2026-12-01', { method: 'logo_image' }), src('$29 per month', '2026-12-30')] }, { 'https://v.example/pricing': '$29 per month logo.png' });
    expectRun('image rows and fresh dates are never re-read', go(s), { code: 0, includes: ['Pages opened: 0', 'Dates moved: 0'] });

    s = setup({ s: [src('$29 per month', '2026-12-15')] }, {});
    expectRun('a page that could not be read moves nothing', go(s), { code: 0, includes: ['Dates moved: 0', 'page not given'] });

    s = setup({ s: [src('$29 per month', '2026-12-15')] }, { 'https://v.example/pricing': '$29 per month' });
    expectRun('--dry-run writes nothing', go(s, ['--dry-run']), { code: 0, includes: ['Dates moved: 1'] });
    check('dry run left the file alone', s.after() === s.text);

    const one = '{\n "s": [ {"url":"https://v.example/pricing","quote":"a \\"q\\" b","date":"2026-12-15","method":"browser_page_text"} ],\n "n": 1.0\n}\n';
    s = setup(one, { 'https://v.example/pricing': 'a "q" b' });
    expectRun('odd formatting and escaped quotes survive', go(s), { code: 0, includes: ['Dates moved: 1'] });
    check('only the 10 date characters changed', s.after() === one.replace('2026-12-15', T));
    check('scanDates skips change_log and non-date strings', scanDates('{"date":"n/a","change_log":[{"date":"2026-01-01"}],"x":{"checked_on":"2026-12-01"}}').size === 1);

    const a = JSON.stringify({ p: [{ price: 29, date: '2026-12-15', change_log: [{ date: '2026-11-01' }] }] });
    const P = (b) => datesOnlyProblems(a, b, T);
    check('dates-only: a price change fails', P(a.replace('29', '35')).length > 0);
    check('dates-only: a date moved back fails', P(a.replace('2026-12-15', '2026-12-01')).length > 0);
    check('dates-only: a future date fails', P(a.replace('2026-12-15', '2027-02-01')).length > 0);
    check('dates-only: a change_log date change fails', P(a.replace('2026-11-01', '2026-12-01')).length > 0);
    check('dates-only: an added key fails', P(a.replace('"price"', '"x":1,"price"')).length > 0);
    check('dates-only: reformatting fails', P(JSON.stringify(JSON.parse(a.replace('2026-12-15', T)), null, 2)).length > 0);
    check('dates-only: a forward read date passes', P(a.replace('2026-12-15', T)).length === 0);

    // the checker against a real git base
    const repo = mkdtempSync(join(tmpdir(), 'pf-ldc-'));
    const g = (...x) => spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...x], { encoding: 'utf8' });
    mkdirSync(join(repo, 'data')); mkdirSync(join(repo, 'src'));
    writeFileSync(join(repo, 'data', 'a.json'), a); writeFileSync(join(repo, 'src', 'p.txt'), 'x');
    g('init', '-q'); g('add', '.'); g('commit', '-q', '-m', 'base');
    const chk = () => { const r = spawnSync('node', [join(process.cwd(), C), '--base', 'HEAD', '--today', T], { encoding: 'utf8', cwd: repo }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
    writeFileSync(join(repo, 'data', 'a.json'), a.replace('2026-12-15', T));
    expectRun('checker passes a dates-only change', chk(), { code: 0, includes: ['DATES ONLY: PASS. 1 read dates'] });
    writeFileSync(join(repo, 'src', 'p.txt'), 'y');
    expectRun('checker fails when another file changes', chk(), { code: 1, includes: ['src/p.txt: not a data file'] });
    writeFileSync(join(repo, 'src', 'p.txt'), 'x'); writeFileSync(join(repo, 'data', 'a.json'), a.replace('29', '30'));
    expectRun('checker fails when a value changes', chk(), { code: 1, includes: ['DATES ONLY: FAIL', 'not a read date'] });
  },
};
