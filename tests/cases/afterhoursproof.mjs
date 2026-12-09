// src/lib/afterhoursproof.mjs: the page #2 asset gate (brief D118) on hand-made rows, plus the live data file.
const A = await import('../../src/lib/afterhoursproof.mjs');

const U = 'https://v.example/';
const q = { url: U, quote: 'words', date: '2026-12-09' };
const silent = { status: 'not_stated', sources: [], pages_checked: [U] };
const stated = { status: 'stated', sources: [q] };
const row = (o = {}) => ({ vendor: 'V', type: 'live', after_hours_page: U, pages: [U], hours: silent, holidays: silent, fees: silent, choose_hours: silent, ...o });
const data = (vendors, extra = {}) => ({ vendors, excluded: [], discrepancies: [], ...extra });

export const afterhoursproof = {
  name: 'afterhoursproof',
  async run({ check }) {
    const g1 = A.ahGate(data([row({ hours: stated, holidays: stated }), row({ fees: stated })]));
    check('gate: 3 of 6 gate cells stated passes (half)', g1.checked === 3 && g1.total === 6 && g1.pass, JSON.stringify(g1));
    const g2 = A.ahGate(data([row({ hours: stated }), row()]));
    check('gate: vendor silence is not counted (1 of 6 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = A.ahGate(data([row({ fees: { status: 'no_extra', sources: [] } })]));
    check('gate: a status without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const g4 = A.ahGate(data([row({ choose_hours: stated })]));
    check('gate: (d) is shown but not counted', g4.checked === 0 && g4.total === 3, JSON.stringify(g4));
    check('problems: missing date is a problem', A.ahProblems(data([row({ hours: { status: 'stated', sources: [{ url: U, quote: 'w' }] } })])).length === 1);
    check('problems: a quote from a page not in the pages read is a problem', A.ahProblems(data([row({ hours: { status: 'stated', sources: [{ ...q, url: 'https://other.example/' }] } })])).length === 1);
    check('problems: "not stated" without the pages read is a problem', A.ahProblems(data([row({ fees: { status: 'not_stated', sources: [] } })])).length === 1);
    check('problems: a one-page discrepancy needs two quotes', A.ahProblems(data([row()], { discrepancies: [{ vendor: 'V', urls: [U], quotes: ['a'], date: '2026-12-09' }] })).length === 1);
    check('problems: clean rows pass', A.ahProblems(data([row({ hours: stated })], { discrepancies: [{ vendor: 'V', urls: [U], quotes: ['a', 'b'], date: '2026-12-09' }] })).length === 0);
    const live = A.ahGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', A.ahProblems().length === 0, A.ahProblems().join('; '));
  },
};
