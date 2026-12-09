// src/lib/medicalproof.mjs: the page #5 asset gate (brief D120) on hand-made rows, plus the live data file.
const A = await import('../../src/lib/medicalproof.mjs');

const U = 'https://v.example/';
const q = { url: U, quote: 'words', date: '2026-12-09' };
const silent = { status: 'not_stated', sources: [], pages_checked: [U] };
const nf = { status: 'not_found', sources: [], pages_checked: [U] };
const stated = { status: 'stated', sources: [q] };
const row = (o = {}) => ({ vendor: 'V', type: 'live', main_page: U, pages: [U], hipaa: silent, baa: nf, oncall: silent, delivery: silent, ...o });
const base = { hhs: { ...q, reviewed: 'x' }, mas: { ...q, site: U } };
const data = (vendors, extra = {}) => ({ ...base, vendors, excluded: [], discrepancies: [], ...extra });

export const medicalproof = {
  name: 'medicalproof',
  async run({ check }) {
    const g1 = A.medGate(data([row({ hipaa: stated, baa: stated }), row({ oncall: stated, delivery: stated })]));
    check('gate: 4 of 8 cells stated passes (half)', g1.checked === 4 && g1.total === 8 && g1.pass, JSON.stringify(g1));
    const g2 = A.medGate(data([row({ hipaa: stated }), row()]));
    check('gate: silence and "not found" are not counted (1 of 8 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = A.medGate(data([row({ baa: { status: 'stated', sources: [] } })]));
    check('gate: a status without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    check('problems: missing date is a problem', A.medProblems(data([row({ hipaa: { status: 'stated', sources: [{ url: U, quote: 'w' }] } })])).length === 1);
    check('problems: a quote from a page not in the pages read is a problem', A.medProblems(data([row({ hipaa: { status: 'stated', sources: [{ ...q, url: 'https://other.example/' }] } })])).length === 1);
    check('problems: "not found" outside the BAA cell is a problem', A.medProblems(data([row({ oncall: nf })])).length === 1);
    check('problems: "not stated" without the pages read is a problem', A.medProblems(data([row({ delivery: { status: 'not_stated', sources: [] } })])).length === 1);
    check('problems: missing HHS or MAS source is a problem', A.medProblems({ ...data([row()]), mas: { url: U } }).length === 1);
    check('problems: clean rows pass', A.medProblems(data([row({ hipaa: stated })])).length === 0);
    const live = A.medGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', A.medProblems().length === 0, A.medProblems().join('; '));
  },
};
