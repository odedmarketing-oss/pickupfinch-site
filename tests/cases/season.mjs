// src/lib/season.mjs: the page #4 asset gate, the seasonal curve and the 12-month model, on hand-made data,
// plus checks on the live data files. Independent of page text.
const S = await import('../../src/lib/season.mjs');

const q = { url: 'https://v.example/', quote: 'words', date: '2026-11-30' };
const st = { status: 'stated', rule: 'r', sources: [q] };
const ns = { status: 'not_stated', checked: ['https://v.example/'] };
const vrow = (o = {}) => ({ vendor: 'V', resize_model: 'both', resize: ns, rollover: ns, notice: ns, increment: ns, other: [], ...o });
const plan = (o) => ({ vendor: 'V', plan: 'T', price_usd_per_month: null, minutes_included: null, calls_included: null, overage_usd_per_minute: null, overage_usd_per_call: null, billing_unit: 'call', service_type: 'live', ...o });
const flat = Array(12).fill(1);

export const season = {
  name: 'season',
  async run({ check }) {
    // gate: 4 cells per vendor; only "stated" with a quote counts
    const g1 = S.flexGate({ vendors: [vrow({ resize: st, notice: st }), vrow()] });
    check('gate: 2 stated of 8 cells fails (below half)', g1.checked === 2 && g1.total === 8 && !g1.pass, JSON.stringify(g1));
    const g2 = S.flexGate({ vendors: [vrow({ resize: st, notice: st, rollover: st, increment: st })] });
    check('gate: all four stated passes', g2.pass && g2.checked === 4);
    check('gate: "stated" without a quote does not count', S.flexGate({ vendors: [vrow({ resize: { status: 'stated', rule: 'r', sources: [] } })] }).checked === 0);
    check('problems: "not stated" needs the pages read', S.flexProblems({ vendors: [vrow({ rollover: { status: 'not_stated' } })] }).length === 1);
    check('problems: clean row passes', S.flexProblems({ vendors: [vrow()] }).length === 0);

    // monthly calls: largest remainder keeps the year at exactly 12 x S
    const c = S.monthlyCalls(30, [0.68, 0.71, 0.79, 0.93, 1.11, 1.47, 1.66, 1.38, 1.05, 0.85, 0.7, 0.67]);
    check('monthly calls add up to 12 x S', c.reduce((a, b) => a + b, 0) === 360, c.join());

    // curve: each year scaled to its own average, so a level jump between years does not tilt the shape
    const weeks = [];
    const start = Date.UTC(2021, 10, 7); // Sunday 2021-11-07
    for (let i = 0; i < 104; i++) {
      const d = new Date(start + i * 7 * 864e5);
      const mid = new Date(d.getTime() + 3 * 864e5);
      const level = i < 52 ? 1 : 3; // year two three times higher
      const v = (mid.getUTCMonth() === 6 ? 2 : 1) * 10 * level; // July twice the other months
      weeks.push({ week_start: d.toISOString().slice(0, 10), ac_repair: v, furnace_repair: 0 });
    }
    const { curve, years } = S.seasonalCurve(weeks);
    check('curve: two complete Nov-Oct years, mean 1.0', years === 2 && Math.abs(curve.reduce((a, b) => a + b, 0) / 12 - 1) < 1e-9, `${years}`);
    check('curve: July = 2 x other months despite the level jump', Math.abs(curve[6] / curve[0] - 2) < 1e-9, curve.map((x) => x.toFixed(3)).join());

    // 12-month model on per-call tiers: small tier (P 50, 10 incl, 2.5 over), big tier (P 260, 100 incl, 2.99 over)
    const tiers = [plan({ plan: 'S', price_usd_per_month: 50, calls_included: 10, overage_usd_per_call: 2.5 }), plan({ plan: 'B', price_usd_per_month: 260, calls_included: 100, overage_usd_per_call: 2.99 })];
    const year = [10, 10, 10, 10, 10, 100, 100, 10, 10, 10, 10, 10];
    const r = S.annualCost(tiers, year, 'low', 'both');
    check('both: resize picks the cheapest tier each month', r.resize.total === 10 * 50 + 2 * 260 && r.resize.months[5].tier === 'B', JSON.stringify(r.resize.total));
    check('stay: the single tier with the lowest year total', r.stay.tier === 'S' && r.stay.total === 12 * 50 + 2 * 90 * 2.5, JSON.stringify(r.stay));
    const up = S.annualCost(tiers, year, 'low', 'up_only');
    check('up_only: never moves down after the peak', up.resize.months.slice(6).every((m) => m.tier === 'B') || up.resize.total === up.stay.total, JSON.stringify(up.resize.months.map((m) => m.tier)));
    check('up_only is never cheaper than both', up.resize.total >= r.resize.total);
    const single = S.annualCost([tiers[0]], year, 'low', 'single_plan');
    check('single_plan: stay = resize', single.stay.total === single.resize.total);
    const busy = S.annualCost([tiers[0]], [400, ...Array(11).fill(10)], 'low', 'single_plan', { maxPerDay: 10 });
    check('D21 A1: a month above the stated interactions/day is not computable', busy.total === null && /January/.test(busy.why), busy.why);
    check('not_stated resize model is not computable', S.annualCost(tiers, flat.map(() => 10), 'low', 'not_stated').total === null);

    // live data
    check('live data: asset gate passes (22 of 32)', S.flexGate().pass && S.flexGate().checked === 22 && S.flexGate().total === 32, JSON.stringify(S.flexGate()));
    check('live data: flex quotes complete', S.flexProblems().length === 0, S.flexProblems().join('; '));
    const live = S.seasonalCurve();
    check('live data: curve averages 1.0 over 12 months', Math.abs(live.curve.reduce((a, b) => a + b, 0) / 12 - 1) < 1e-9);
  },
};
