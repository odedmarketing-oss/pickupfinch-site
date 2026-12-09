// src/lib/remoteproof.mjs: the page #13 asset gate (brief D119) on hand-made rows, plus the live data file.
const A = await import('../../src/lib/remoteproof.mjs');

const U = 'https://v.example/';
const q = { url: U, quote: 'words', date: '2026-12-09' };
const silent = { status: 'not_stated', sources: [], pages_checked: [U] };
const stated = { status: 'stated', sources: [q] };
const row = (o = {}) => ({ vendor: 'V', type: 'live', main_page: U, pages: [U], based: silent, workplace: silent, hiring: silent, ...o });
const data = (vendors, extra = {}) => ({ vendors, excluded: [], discrepancies: [], ...extra });

export const remoteproof = {
  name: 'remoteproof',
  async run({ check }) {
    const g1 = A.rvGate(data([row({ based: stated, workplace: stated }), row({ hiring: stated })]));
    check('gate: 3 of 6 gate cells stated passes (half)', g1.checked === 3 && g1.total === 6 && g1.pass, JSON.stringify(g1));
    const g2 = A.rvGate(data([row({ based: stated }), row()]));
    check('gate: vendor silence is not counted (1 of 6 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = A.rvGate(data([row({ hiring: { status: 'us', sources: [] } })]));
    check('gate: a status without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    check('problems: missing date is a problem', A.rvProblems(data([row({ based: { status: 'stated', sources: [{ url: U, quote: 'w' }] } })])).length === 1);
    check('problems: a quote from a page not in the pages read is a problem', A.rvProblems(data([row({ based: { status: 'stated', sources: [{ ...q, url: 'https://other.example/' }] } })])).length === 1);
    check('problems: "not stated" without the pages read is a problem', A.rvProblems(data([row({ hiring: { status: 'not_stated', sources: [] } })])).length === 1);
    check('problems: a one-page discrepancy needs two quotes', A.rvProblems(data([row()], { discrepancies: [{ vendor: 'V', urls: [U], quotes: ['a'], date: '2026-12-09' }] })).length === 1);
    check('problems: clean rows pass', A.rvProblems(data([row({ based: stated })], { discrepancies: [{ vendor: 'V', urls: [U], quotes: ['a', 'b'], date: '2026-12-09' }] })).length === 0);
    const live = A.rvGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', A.rvProblems().length === 0, A.rvProblems().join('; '));
  },
};
