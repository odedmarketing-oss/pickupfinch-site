// src/lib/contractorproof.mjs: the page #14 asset gate (brief D107) on hand-made rows, plus the live data file.
const C = await import('../../src/lib/contractorproof.mjs');

const U = 'https://v.example/';
const q = { url: U, quote: 'words', date: '2026-12-07' };
const tp = { electricians: { url: null }, roofers: { url: null }, landscapers: { url: null }, pest_control: { url: null } };
const row = (o = {}) => ({
  vendor: 'V', type: 'live', contractor_page: U, contractor_page_heading: q, pages: [U],
  calls_not_billed: { status: 'not_stated', pages_checked: [U] },
  booking: { status: 'not_stated', tools: [], sources: [], pages_checked: [U] },
  trade_software: { status: 'not_stated', pages_checked: [U] },
  trade_pages: tp, ...o,
});
const a = { status: 'billing_rule', sources: [q] };
const b = { status: 'books_estimates', tools: [], sources: [q] };
const data = (vendors) => ({ vendors, excluded: [], discrepancies: [] });

export const contractorproof = {
  name: 'contractorproof',
  async run({ check }) {
    const g1 = C.cpGate(data([row({ calls_not_billed: a, booking: b }), row()]));
    check('gate: 2 of 4 gate cells stated passes (half)', g1.checked === 2 && g1.total === 4 && g1.pass, JSON.stringify(g1));
    const g2 = C.cpGate(data([row({ booking: b }), row()]));
    check('gate: vendor silence is not counted (1 of 4 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = C.cpGate(data([row({ calls_not_billed: { status: 'billing_rule', sources: [] } })]));
    check('gate: a stated cell without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const g4 = C.cpGate(data([row({ trade_software: { status: 'stated', tools: ['words'], sources: [q] } })]));
    check('gate: (c) and (d) are shown but not counted', g4.checked === 0 && g4.total === 2, JSON.stringify(g4));
    check('problems: clean rows pass', C.cpProblems(data([row({ calls_not_billed: a, booking: b })])).length === 0, C.cpProblems(data([row({ calls_not_billed: a, booking: b })])).join('; '));
    check('problems: missing date is a problem', C.cpProblems(data([row({ calls_not_billed: { status: 'billing_rule', sources: [{ url: U, quote: 'w' }] } })])).length === 1);
    check('problems: a quote from a page not in the pages read is a problem', C.cpProblems(data([row({ booking: { ...b, sources: [{ ...q, url: 'https://other.example/' }] } })])).length === 1);
    check('problems: a booking tool not in any quote is a problem', C.cpProblems(data([row({ booking: { ...b, tools: ['Calendly'] } })])).length === 1);
    check('problems: a trade page without its heading quote is a problem', C.cpProblems(data([row({ trade_pages: { ...tp, roofers: { url: U } } })])).length === 1);
    check('problems: an unknown status is a problem', C.cpProblems(data([row({ calls_not_billed: { status: 'free', sources: [q] } })])).length === 1);
    const live = C.cpGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', C.cpProblems().length === 0, C.cpProblems().join('; '));
  },
};
