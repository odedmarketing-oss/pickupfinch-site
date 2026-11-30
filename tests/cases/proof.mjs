// src/lib/proof.mjs: the page #3 asset gate (brief #3, decision D16 A2) on hand-made rows, plus the live data file.
const P = await import('../../src/lib/proof.mjs');

const ST = { id: 'servicetitan_marketplace', complete: true, quotes: [] };
const q = { url: 'https://v.example/', quote: 'words', date: '2026-11-30' };
const row = (o = {}) => ({
  vendor: 'V',
  fsm_claimed: { status: 'not_stated', names: [], checked: ['https://v.example/'], sources: [] },
  method: { status: 'not_stated', checked: ['https://v.example/'], sources: [] },
  dispatch: { status: 'not_stated', checked: ['https://v.example/'], sources: [] },
  servicetitan_list: 'not_listed',
  ...o,
});
const data = (vendors, lists = [ST]) => ({ official_lists: lists, vendors, fsm_builtins: [] });

export const proof = {
  name: 'proof',
  async run({ check }) {
    const stated = { status: 'stated', sources: [q] };
    const full = row({ method: stated, dispatch: stated });
    const g1 = P.gateCount(data([full, row()]));
    check('gate: method + list + dispatch = 3 cells; silent row = list only', g1.checked === 4 && g1.total === 6 && g1.pass, JSON.stringify(g1));
    const g2 = P.gateCount(data([row(), row()]));
    check('gate: vendor silence is not counted (2 of 6 fails)', g2.checked === 2 && !g2.pass, JSON.stringify(g2));
    const g3 = P.gateCount(data([full, row()], [{ ...ST, complete: false }]));
    check('gate: an incomplete list does not count', g3.checked === 2 && !g3.pass, JSON.stringify(g3));
    const g5 = P.gateCount(data([full, row()], [{ ...ST, id: 'servicetitan' }]));
    check('gate: only the Marketplace list counts, not the help page', g5.checked === 2 && !g5.pass, JSON.stringify(g5));
    const g4 = P.gateCount(data([row({ method: { status: 'stated', sources: [] } })]));
    check('gate: "stated" without a quote does not count', g4.checked === 1, JSON.stringify(g4));

    check('quotes: missing date is a problem', P.quoteProblems(data([row({ dispatch: { status: 'stated', sources: [{ url: 'u', quote: 'x' }] } })])).length === 1);
    check('quotes: "not stated" needs the pages read', P.quoteProblems(data([row({ method: { status: 'not_stated', checked: [], sources: [] } })])).length === 1);
    check('quotes: clean rows pass', P.quoteProblems(data([full])).length === 0);

    const live = P.gateCount();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass, JSON.stringify(live));
    check('live data: every quote has url, words and date', P.quoteProblems().length === 0, P.quoteProblems().join('; '));
  },
};
