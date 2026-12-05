// src/lib/emergencyproof.mjs: the page #12 asset gate (brief D92) on hand-made rows, plus the live data file.
const E = await import('../../src/lib/emergencyproof.mjs');

const U = 'https://v.example/';
const q = { url: U, quote: 'words', date: '2026-12-05' };
const silent = { status: 'not_stated', sources: [], pages_checked: [U] };
const stated = { status: 'stated', sources: [q] };
const row = (o = {}) => ({ vendor: 'V', type: 'live', emergency_page: U, pages: [U], who_decides: silent, reach: silent, no_answer: silent, dispatch_plans: silent, transfer_billing: silent, ...o });
const data = (vendors) => ({ vendors, excluded: [], discrepancies: [] });

export const emergencyproof = {
  name: 'emergencyproof',
  async run({ check }) {
    const g1 = E.emGate(data([row({ reach: stated, no_answer: stated }), row({ transfer_billing: stated })]));
    check('gate: 3 of 6 gate cells stated passes (half)', g1.checked === 3 && g1.total === 6 && g1.pass, JSON.stringify(g1));
    const g2 = E.emGate(data([row({ reach: stated }), row()]));
    check('gate: vendor silence is not counted (1 of 6 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = E.emGate(data([row({ reach: { status: 'stated', sources: [] } })]));
    check('gate: "stated" without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const g4 = E.emGate(data([row({ who_decides: stated, dispatch_plans: stated })]));
    check('gate: (a) and (d) are shown but not counted', g4.checked === 0 && g4.total === 3, JSON.stringify(g4));
    check('problems: missing date is a problem', E.emProblems(data([row({ reach: { status: 'stated', sources: [{ url: U, quote: 'w' }] } })])).length === 1);
    check('problems: a quote from a page not in the pages read is a problem', E.emProblems(data([row({ reach: { status: 'stated', sources: [{ ...q, url: 'https://other.example/' }] } })])).length === 1);
    check('problems: "not stated" without the pages read is a problem', E.emProblems(data([row({ reach: { status: 'not_stated', sources: [] } })])).length === 1);
    check('problems: clean rows pass', E.emProblems(data([row({ reach: stated })])).length === 0);
    const live = E.emGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', E.emProblems().length === 0, E.emProblems().join('; '));
  },
};
