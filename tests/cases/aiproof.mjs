// src/lib/aiproof.mjs: the page #9 cost rules (R7-R10) and asset gate on hand-made rows, plus the live data file.
const A = await import('../../src/lib/aiproof.mjs');

const q = { url: 'https://v.example/', quote: 'words', date: '2026-12-01' };
const silent = { status: 'not_stated', sources: [] };
const said = { status: 'stated', sources: [q] };
const cells = (o = {}) => Object.fromEntries(A.CELLS.map((k) => [k, o[k] ?? silent]));
const plan = (plan, price, included, over = null) => ({ plan, price_usd_per_month: price, included, overage_usd_per_unit: over, setup_fee_usd: null, sources: [q] });
const row = (vendor, billing, plans, o = {}) => ({ vendor, pages: ['https://v.example/'], billing, plans, cells: cells(o) });
const data = (vendors) => ({ vendors, excluded: [] });

export const aiproof = {
  name: 'aiproof',
  async run({ check }) {
    // R7 upgrade: 30 calls x 2.0-2.5 min = 60-75 min fits 100; 100 calls (200-250) needs the 500-minute plan
    const up = data([row('U', { unit: 'minute', over_rule: 'upgrade' }, [plan('S', 49, 100), plan('M', 149, 500)])]);
    const u30 = A.aiCost('U', 30, up), u100 = A.aiCost('U', 100, up);
    check('R7: plan that covers the usage is used', u30.low === 49 && u30.high === 49 && u100.low === 149, JSON.stringify([u30, u100]));
    const u200 = A.aiCost('U', 300, up);
    check('R7: above the largest plan is not computable', !u200.computable, JSON.stringify(u200));
    // R1 overage per minute
    const ov = data([row('O', { unit: 'minute', over_rule: 'overage' }, [plan('S', 100, 150, 1)])]);
    const o100 = A.aiCost('O', 100, ov);
    check('R1: overage at both ends (200-250 min over 150)', o100.low === 150 && o100.high === 200, JSON.stringify(o100));
    const nov = data([row('N', { unit: 'minute', over_rule: 'overage' }, [plan('S', 100, 150, null)])]);
    check('R1: no overage rate above the limit is not computable', !A.aiCost('N', 100, nov).computable);
    // R8 unique customers: 200 calls -> 134 to 200 customers
    const uc = data([row('G', { unit: 'unique_customer', over_rule: 'overage' }, [plan('S', 79, 100, 0.79), plan('M', 129, 500, 0.26)])]);
    const g200 = A.aiCost('G', 200, uc);
    check('R8: unique customers range (134 low, 200 high)', g200.low === 105.86 && g200.high === 129, JSON.stringify(g200));
    // R9 packs: 100 calls x 2.0 x 15 = 3,000 credits; Core 2,000 + 2 packs of 500 at $20
    const pk = data([row('P', { unit: 'credit', credits_per_minute: 15, over_rule: 'packs', packs: [{ credits: 500, usd: 20 }] }, [plan('L', 0, 0), plan('C', 49, 2000), plan('G', 119, 6000)])]);
    const p100 = A.aiCost('P', 100, pk);
    check('R9: packs bought whole (3,000 low -> $89; 3,750 high -> $119 tier)', p100.low === 89 && p100.high === 119, JSON.stringify(p100));
    // gate
    const g1 = A.aiGate(data([row('V', { unit: 'call', over_rule: 'overage' }, [plan('S', 1, 1, 1)], Object.fromEntries(A.CELLS.slice(0, 5).map((k) => [k, said])))]));
    check('gate: 5 of 9 quoted passes', g1.checked === 5 && g1.total === 9 && g1.pass, JSON.stringify(g1));
    const g2 = A.aiGate(data([row('V', { unit: 'call', over_rule: 'overage' }, [plan('S', 1, 1, 1)], { counted: { status: 'stated', sources: [] } })]));
    check('gate: stated without a quote does not count', g2.checked === 0 && !g2.pass, JSON.stringify(g2));
    check('problems: stated without a quote is a problem', A.aiProblems(data([row('V', { unit: 'call', over_rule: 'overage' }, [plan('S', 1, 1, 1)], { counted: { status: 'stated', sources: [] } })])).some((x) => /without a quote/.test(x)));
    check('problems: missing date is a problem', A.aiProblems(data([row('V', { unit: 'call', over_rule: 'overage' }, [plan('S', 1, 1, 1)], { counted: { status: 'stated', sources: [{ url: 'u', quote: 'w' }] } })])).length === 1);
    check('problems: unknown billing unit is a problem', A.aiProblems(data([row('V', { unit: 'token', over_rule: 'overage' }, [plan('S', 1, 1, 1)])])).some((x) => /billing unit/.test(x)));
    // live data
    const live = A.aiGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', A.aiProblems().length === 0, A.aiProblems().join('; '));
    check('live data: CallCow is never a verdict candidate', !A.candidates().includes('CallCow'));
  },
};
