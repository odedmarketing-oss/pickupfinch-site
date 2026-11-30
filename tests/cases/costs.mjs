// src/lib/ledger.mjs: cost rules R1-R6 (data/cost-rules.md) on hand-made plans, independent of the live ledger.
const L = await import('../../src/lib/ledger.mjs');

const plan = (o) => ({ vendor: 'V', plan: 'T', price_usd_per_month: null, minutes_included: null, calls_included: null, overage_usd_per_minute: null, overage_usd_per_call: null, billing_unit: 'minute', service_type: 'live', ...o });

export const costs = {
  name: 'costs',
  async run({ check }) {
    const B = [L.B_LOW, L.B_HIGH];
    check('assumptions: 2.0 to 2.5 billed minutes per call', B[0] === 2 && B[1] === 2.5, JSON.stringify(B));

    // R1: P + max(0, C*B - I) * O, cheapest tier at each end
    const r1 = [plan({ plan: 'S', price_usd_per_month: 99, minutes_included: 50, overage_usd_per_minute: 2.29 }), plan({ plan: 'L', price_usd_per_month: 189, minutes_included: 100, overage_usd_per_minute: 2.09 })];
    const c1 = L.lineCost(r1, 30);
    check('R1 per minute: 30 calls = $121.90 to $156.25 on the small tier', c1.low === 121.9 && c1.high === 156.25 && c1.lowTier === 'S', JSON.stringify(c1));

    // R1 + R5: overage not stated and usage above included = not computable for that tier
    const r5 = [plan({ plan: '50', price_usd_per_month: 250, minutes_included: 50 }), plan({ plan: '100', price_usd_per_month: 395, minutes_included: 100 })];
    const c5 = L.lineCost(r5, 30);
    check('R5: tier without overage skipped when exceeded; next tier used', c5.low === 395 && c5.lowTier === '100', JSON.stringify(c5));
    check('R5: nothing computable gives computable=false', L.lineCost([r5[0]], 30).computable === false);

    // R3: included overage credit pool covers its minutes first (Frontdesk, D22 A1)
    const r3 = [plan({ price_usd_per_month: 99, minutes_included: 200, overage_usd_per_minute: 0.25, overage_credit_pool_minutes: 40 })];
    const c3a = L.lineCost(r3, 100), c3b = L.lineCost(r3, 200);
    check('R3 pool: 100 calls = $99 to $101.50 (250 min - 200 - 40 = 10 x $0.25)', c3a.low === 99 && c3a.high === 101.5, JSON.stringify(c3a));
    check('R3 pool: 200 calls = $139 to $164', c3b.low === 139 && c3b.high === 164, JSON.stringify(c3b));

    // R2: per call
    const r2 = [plan({ billing_unit: 'call', price_usd_per_month: 300, calls_included: 30, overage_usd_per_call: 11.5 })];
    const c2 = L.lineCost(r2, 100);
    check('R2 per call: 300 + 70 x 11.50 = $1,105', c2.low === 1105 && c2.high === 1105, JSON.stringify(c2));

    // R4: Abby Minutes, all AI at B_low (half rate) to all human at B_high
    const r4 = [plan({ billing_unit: 'abby_minute', price_usd_per_month: 164, minutes_included: 50, overage_usd_per_minute: 3.28 })];
    const c4 = L.lineCost(r4, 30);
    check('R4 Abby: 30 calls = $164 (all AI) to $246 (all human)', c4.low === 164 && c4.high === 246, JSON.stringify(c4));

    // tie: same cost, more included wins
    const tie = [plan({ billing_unit: 'call', plan: 'Starter 10', price_usd_per_month: 50, calls_included: 10, overage_usd_per_call: 2.5 }), plan({ billing_unit: 'call', plan: '100', price_usd_per_month: 275, calls_included: 100, overage_usd_per_call: 2.99 })];
    check('tie in cost picks the tier with more included', L.lineCost(tie, 100).lowTier === '100');

    // R6: cheaper only if high < other low; overlaps form a group
    const g = L.lowestGroup(new Map([['A', { low: 99, high: 110, computable: true }], ['B', { low: 100, high: 100, computable: true }], ['C', { low: 120, high: 150, computable: true }]]));
    check('R6: overlapping ranges are one group, clear loser excluded', g.join() === 'A,B', g.join());
    check('money format', L.usd(1105) === '$1,105' && L.usd(121.9) === '$121.90' && L.usd(2.995) === '$2.995' && L.usd(null) === 'not computable');
  },
};
