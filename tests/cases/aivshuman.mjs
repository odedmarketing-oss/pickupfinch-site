// src/lib/aivshuman.mjs: the page #10 in-house rule (R11), staffing gate and checks, plus the live data files.
const V = await import('../../src/lib/aivshuman.mjs');
const { SCENARIOS } = await import('../../src/lib/ledger.mjs');

const q = (field) => ({ field, url: 'https://v.example/', quote: 'words', date: '2026-12-01' });
const base = (o = {}) => ({
  in_house: {
    wage: { annual_median_usd: 36000, annual_p25_usd: 30000, annual_p75_usd: 42000, sources: ['annual_median_usd', 'annual_p25_usd', 'annual_p75_usd'].map(q) },
    benefits: { total_comp_per_hour: 30, wages_per_hour: 20, paid_leave_per_hour: 4, sources: ['total_comp_per_hour', 'wages_per_hour', 'paid_leave_per_hour'].map(q) },
  },
  staffing: [
    { vendor: 'A', stance: 'no_ai', pages: ['https://a.example/'], sources: [q('stance')] },
    { vendor: 'B', stance: 'not_read', pages: ['https://b.example/'], sources: [], note: 'HTTP 403' },
  ],
  serp: { results: [] },
  ...o,
});

export const aivshuman = {
  name: 'aivshuman',
  async run({ check }) {
    // R11: 36,000 x 30/24 / 12 = 3,750 (low); 36,000 x 30/20 / 12 = 4,500 (high)
    const ih = V.inHouse(base());
    check('R11: in-house range from the two benefit factors', ih.low === 3750 && ih.high === 4500, JSON.stringify(ih));
    const odd = base(); odd.in_house.wage.annual_median_usd = 38010; odd.in_house.benefits = { ...odd.in_house.benefits, total_comp_per_hour: 36.73, wages_per_hour: 25.22, paid_leave_per_hour: 2.77 };
    const r = V.inHouse(odd);
    check('R11: rounded to the dollar (38,010 with BLS factors -> 4,157 to 4,613)', r.low === 4157 && r.high === 4613, JSON.stringify(r));
    check('problems: clean rows pass', V.vhProblems(base()).length === 0, V.vhProblems(base()).join('; '));
    const g = V.staffingGate(base());
    check('gate: 1 of 2 quoted passes at half', g.checked === 1 && g.total === 2 && g.pass, JSON.stringify(g));
    const noQuote = base({ staffing: [{ vendor: 'A', stance: 'no_ai', pages: ['p'], sources: [] }] });
    check('problems: stance without a quote is a problem', V.vhProblems(noQuote).some((x) => /without a quote/.test(x)));
    check('gate: stance without a quote does not count', !V.staffingGate(noQuote).pass);
    const noReason = base({ staffing: [{ vendor: 'B', stance: 'not_read', pages: ['p'], sources: [] }] });
    check('problems: not read without a reason is a problem', V.vhProblems(noReason).some((x) => /without a reason/.test(x)));
    const badSum = base(); badSum.in_house.benefits.total_comp_per_hour = 20;
    check('problems: benefits that do not add up are a problem', V.vhProblems(badSum).some((x) => /do not add up/.test(x)));
    const undated = base(); undated.in_house.wage.sources[0] = { field: 'annual_median_usd', url: 'u', quote: 'w' };
    check('problems: an undated BLS quote is a problem', V.vhProblems(undated).some((x) => /annual_median_usd/.test(x)));
    const badStance = base({ staffing: [{ vendor: 'A', stance: 'maybe', pages: ['p'], sources: [q('s')] }] });
    check('problems: unknown stance is a problem', V.vhProblems(badStance).some((x) => /stance/.test(x)));
    // live data
    check('live data: every quote has url, words and date', V.vhProblems().length === 0, V.vhProblems().join('; '));
    const lg = V.staffingGate();
    check(`live data: staffing gate passes (${lg.checked} of ${lg.total})`, lg.pass);
    const live = V.liveTable(), ai = V.aiTable();
    check('live data: MessageExpress is never in the live group', !Object.keys(live).some((k) => /MessageExpress/.test(k)));
    check('live data: no name is in both groups', Object.keys(live).every((k) => !(k in ai)));
    check('live data: Abby all human costs more than Abby all AI at every scenario', SCENARIOS.every((C) => live[V.ABBY_HUMAN][C].low >= ai['Abby Connect'][C].low));
    check('live data: in-house is the same at every scenario', V.inHouse().low === 4157);
  },
};
