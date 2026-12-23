// src/lib/billmath.mjs + src/lib/billcalc.mjs: the page #11 calculator math, cross-checked against the older engines.
const M = await import('../../src/lib/billmath.mjs');
const B = await import('../../src/lib/billcalc.mjs');
const { SCENARIOS, lineCost } = await import('../../src/lib/ledger.mjs');
const { aiCost, packsPrice } = await import('../../src/lib/aiproof.mjs');
const { abbyAllHuman, liveLines, liveName, ABBY_HUMAN } = await import('../../src/lib/aivshuman.mjs');

export const billcalc = {
  name: 'billcalc',
  async run({ check }) {
    const near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;
    // planCost: each rule on a hand-worked case
    const minute = { name: 'm', unit: 'minute', price: 100, inc: 50, over: 2, rule: 'overage' };
    check('minute plan inside its minutes costs the price', near(M.planCost(minute, 20, 2, 1), 100)); // 40 min
    check('minute plan over: 100 + (30 x 2 - 50) x 2 = 120', near(M.planCost(minute, 30, 2, 1), 120));
    check('overage rate not stated and usage over: not computable', M.planCost({ ...minute, over: null }, 30, 2, 1) === null);
    check('overage rate not stated but usage inside: still the price', near(M.planCost({ ...minute, over: null }, 20, 2, 1), 100));
    check('stop rule: over the limit is not computable', M.planCost({ ...minute, rule: 'stop' }, 30, 2, 1) === null);
    check('included amount not stated: not computable', M.planCost({ ...minute, inc: null }, 1, 1, 1) === null);
    check('price not stated: not computable', M.planCost({ ...minute, price: null }, 1, 1, 1) === null);
    const call = { name: 'c', unit: 'call', price: 50, inc: 10, over: 3, rule: 'overage' };
    check('call plan: 50 + (14 - 10) x 3 = 62, minutes do not matter', near(M.planCost(call, 14, 5, 1), 62) && near(M.planCost(call, 14, 1, 1), 62));
    const abby = { ...minute, factor: 0.5 };
    check('factor 0.5 halves the billed minutes: 30 x 2 x 0.5 = 30 inside 50', near(M.planCost(abby, 30, 2, 1), 100));
    const pool = { ...minute, pool: 40 };
    check('overage pool: 100 calls x 2 = 200, 50 + 40 free, 110 over x 2 = 320', near(M.planCost(pool, 100, 2, 1), 320));
    const credit = { name: 'k', unit: 'credit', price: 49, inc: 2000, rule: 'packs', cpm: 15, packs: [{ credits: 500, usd: 20 }] };
    check('credits: 100 x 2 x 15 = 3,000, 1,000 over = 2 packs = 49 + 40', near(M.planCost(credit, 100, 2, 1), 89));
    check('credits: 1,001 over buys 3 packs not 2.002', near(M.planCost({ ...credit, inc: 1999 }, 100, 2, 1), 49 + 3 * 20 - 0));
    // mixed packs: what ServiceAgent's own calculator and plan builder showed on 2026-12-23
    const saPacks = [[500, 20], [1000, 35], [2500, 80], [5000, 150], [10000, 269], [50000, 1100], [100000, 1999]].map(([credits, usd]) => ({ credits, usd }));
    const packed = (over) => M.planCost({ name: 's', unit: 'credit', price: 0, inc: 0, rule: 'packs', cpm: 1, packs: saPacks }, over, 1, 1);
    const seen = [[900, 35], [1445, 55], [2400, 80], [3000, 100], [4800, 150], [9000, 269], [29500, 807], [49500, 1100]];
    check("credit packs: cheapest mix matches the vendor's own calculator readings", seen.every(([o, u]) => near(packed(o), u)), seen.map(([o]) => `${o}: ${packed(o)}`).join('; '));
    check('credit packs: billmath and aiproof agree', Array.from({ length: 150 }, (_, i) => 137 + i * 300).every((o) => near(packed(o), packsPrice(o, saPacks))));
    const uniq = { name: 'u', unit: 'unique', price: 79, inc: 100, over: 0.79, rule: 'overage' };
    check('unique callers: 100 calls at 1 per customer = 100 inside', near(M.planCost(uniq, 100, 2, 1), 79));
    check('unique callers: 150 calls at 1.5 per customer = 100 inside', near(M.planCost(uniq, 150, 2, 1.5), 79));
    check('unique callers round up: 101 at 1 = 101, 1 over x 0.79', near(M.planCost(uniq, 101, 2, 1), 79.79));
    // bestPlan: cheapest computable, tie goes to more included
    const a = { name: 'a', unit: 'minute', price: 10, inc: 5, over: null, rule: 'overage' };
    const b = { name: 'b', unit: 'minute', price: 10, inc: 8, over: null, rule: 'overage' };
    check('tie on cost goes to the plan with more included', M.bestPlan([a, b], 2, 2, 1).tier === 'b');
    check('no computable plan: null', M.bestPlan([a, b], 100, 2, 1) === null);

    // cross-check against the older engines for every service at many volumes, both ends
    const vols = [...new Set([...SCENARIOS, ...B.GRID, 1, 5, 7, 13, 37, 60, 75, 150, 250, 300, 500, 600])];
    const liveMap = new Map(liveLines().map(([k, v]) => [liveName(k), v]));
    let bad = [];
    for (const l of B.LINES) {
      for (const C of vols) {
        const e = l.type === 'ai' ? aiCost(l.name, C) : l.name === ABBY_HUMAN ? abbyAllHuman(C) : lineCost(liveMap.get(l.name), C);
        const m = B.rangeAt(l, C);
        if (m.low !== e.low || m.high !== e.high || m.lowTier !== e.lowTier || m.highTier !== e.highTier) bad.push(`${l.name} at ${C}`);
      }
    }
    check(`cross-check: ${B.LINES.length} services x ${vols.length} volumes match the older engines`, bad.length === 0, bad.slice(0, 5).join('; '));
    check('live data: every line has plans the math can use', B.billcalcProblems().length === 0, B.billcalcProblems().join('; '));
    check('problems: a plan with an unknown rule is a problem', B.billcalcProblems([{ name: 'x', type: 'ai', plans: [{ name: 'p', unit: 'minute', rule: 'free' }] }]).some((x) => /rule/.test(x)));
    check('problems: a line with no plans is a problem', B.billcalcProblems([{ name: 'x', type: 'live', plans: [] }]).some((x) => /no plans/.test(x)));

    // steps and rounding
    const ruby = B.lineByName('Ruby');
    const st = B.steps(ruby, B.B_DEFAULT, 1, 600);
    check('steps: cover 1 to 600 with no gaps', st[0].from === 1 && st.at(-1).to === 600 && st.every((s, i) => i === 0 || s.from === st[i - 1].to + 1));
    check('steps: Ruby publishes its overage rates, so every volume has a plan', st.every((s) => s.tier !== null));
    check('rounding: 130 s on a 60-second step bills 3:00', B.billedSeconds(60) === 180 && B.mmss(180) === '3:00');
    check('rounding: 130 s on a 6-second step bills 2:12', B.billedSeconds(6) === 132 && B.mmss(132) === '2:12');
    check('rounding: 130 s on a 30-second step bills 2:30', B.billedSeconds(30) === 150);
    check('rounding: billed by the second bills 2:10', B.billedSeconds(1) === 130);
    check('rounding: no step stated gives null', B.billedSeconds(null) === null);
    check('default minutes sit inside the approved range', B.B_DEFAULT > 2 && B.B_DEFAULT < 2.5);

    // the page script runs priceLine copied as source text: the copy must give the same answers
    const copy = new Function(`return (${M.priceLine.toString()});`)();
    let diff = 0;
    for (const l of B.LINES) for (const C of [1, 12, 40, 100, 333, 600]) for (const Bm of [0.5, 2, 2.25, 5, 10]) {
      const x = copy(l.plans, C, Bm, 1), y = M.priceLine(l.plans, C, Bm, 1);
      if (JSON.stringify(x) !== JSON.stringify(y)) diff++;
    }
    check('script copy: priceLine as source text answers like the module', diff === 0, `${diff} differences`);
    check('script copy: self-contained (no outside names but Math)', !/\b(planCost|bestPlan|LINES|ASSUMPTIONS)\b/.test(M.priceLine.toString()));
  },
};
