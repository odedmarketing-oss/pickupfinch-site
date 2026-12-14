// src/lib/finder.mjs + src/lib/tilefrom.mjs: the picker cards' custom call number and the home page tile figures.
// The custom number is priced in the reader's browser by the calculator's function; these tests prove the build-time
// guard catches a mismatch, and cross-check that function against the page engines at many call numbers.
const F = await import('../../src/lib/finder.mjs');
const T = await import('../../src/lib/tilefrom.mjs');
const { priceLine } = await import('../../src/lib/billmath.mjs');
const { SCENARIOS, linesFor, lineCost, range, usd, NOT_A_CANDIDATE } = await import('../../src/lib/ledger.mjs');
const { costTable, candidates, aiCost } = await import('../../src/lib/aiproof.mjs');
const { aiPlans } = await import('../../src/lib/billcalc.mjs');

export const finder = {
  name: 'finder',
  async run({ check }) {
    const throws = (fn) => { try { fn(); return false; } catch { return true; } };
    // money text: same words as the build's usd()/range()
    check('fmtRange: whole dollars, one number', F.fmtRange(99, 99) === '$99' && F.fmtRange(99, 99) === usd(99));
    check('fmtRange: cents and a range', F.fmtRange(99, 101.5) === '$99 to $101.50' && F.fmtRange(1233.5, 1304.88) === '$1,233.50 to $1,304.88');
    check('fmtRange equals range() for every shared-ledger line at every fixed volume', [...linesFor([...new Set((await import('../../src/lib/ledger.mjs')).LEDGER.plans.map((p) => p.vendor))])].every(([, ps]) => SCENARIOS.every((C) => { const c = lineCost(ps, C); return !c.computable || F.fmtRange(c.low, c.high) === range(c); })));

    // rangeOf: one service, a group, a fixed cost
    const minute = (name, price, inc, over) => ({ name, unit: 'minute', price, inc, over, rule: 'overage' });
    const one = { lo: [minute('m', 100, 50, 2)] };
    const r1 = F.rangeOf(one, 30, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 });
    check('rangeOf one service: 30 calls = 60 to 75 minutes on a 50-minute plan = $120 to $150', r1.low === 120 && r1.high === 150 && r1.n === 1 && r1.of === 1);
    const noRate = { lo: [minute('n', 80, 50, null)] };
    check('rangeOf: overage rate not stated and usage over = null, never a guess', F.rangeOf(noRate, 30, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 }) === null);
    const g = F.rangeOf({ group: [one, noRate, { lo: [minute('b', 300, 1000, 1)] }] }, 30, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 });
    check('rangeOf group: lowest low to highest high over the services that can be priced, and it counts them', g.low === 120 && g.high === 300 && g.n === 2 && g.of === 3);
    check('rangeOf group with nothing computable = null', F.rangeOf({ group: [noRate] }, 30, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 }) === null);
    const addOne = F.rangeOf({ ...one, add: 0.3 }, 30, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 });
    check('rangeOf add: a per-call charge lands on the high end only ($150 + 30 x $0.30 = $159)', addOne.low === 120 && addOne.high === 159);
    check('rangeOf add: rounded to cents', F.rangeOf({ ...one, add: 0.07 }, 33, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 }).high === Math.round((F.rangeOf(one, 33, priceLine, { bl: 2, bh: 2.5, cl: 1, ch: 1.5 }).high + 0.07 * 33) * 100) / 100);
    const fx = F.rangeOf({ fixed: { low: 4157, high: 4613 } }, 999, priceLine, F.K);
    check('rangeOf fixed: the same whatever the call number', fx.low === 4157 && fx.high === 4613);
    check('calcRange: a group with a service left out is not computable (a range needs every service)', F.calcRange({ group: [one, noRate] }, 30).computable === false);

    // Abby Connect: low end all AI (half an Abby Minute), high end all human
    const abby = [...linesFor(['Abby Connect']).values()][0];
    const ac = F.calcFromLedger(abby);
    check('calcFromLedger: Abby Connect low end uses factor 0.5, high end factor 1', ac.lo.every((p) => p.factor === 0.5) && ac.hi.every((p) => p.factor === undefined));

    // cross-check against the page engines well beyond the fixed volumes, for every ledger line and AI service
    const VOL = [1, 7, 30, 45, 60, 100, 137, 200, 260, 333, 450, 600];
    const same = (a, b) => (a.computable ? b.computable && a.low === b.low && a.high === b.high : !b.computable);
    const allVendors = [...new Set((await import('../../src/lib/ledger.mjs')).LEDGER.plans.map((p) => p.vendor))];
    let bad = [];
    for (const [k, ps] of linesFor(allVendors)) for (const C of VOL) if (!same(lineCost(ps, C), F.calcRange(F.calcFromLedger(ps), C))) bad.push(`${k}@${C}`);
    check(`calculator function = shared-ledger engine for every line at ${VOL.length} call numbers${bad.length ? ` (differs: ${bad.slice(0, 5).join(', ')})` : ''}`, bad.length === 0);
    bad = [];
    for (const v of Object.keys(costTable())) for (const C of VOL) { const pl = aiPlans(v); if (!same(aiCost(v, C), F.calcRange({ lo: pl, hi: pl }, C))) bad.push(`${v}@${C}`); }
    check(`calculator function = AI page engine for every AI service at ${VOL.length} call numbers${bad.length ? ` (differs: ${bad.slice(0, 5).join(', ')})` : ''}`, bad.length === 0);

    // finishCards: order, bars, and the guard
    const cost = (lo, hi) => Object.fromEntries(SCENARIOS.map((C) => [C, { low: lo, high: hi, computable: true }]));
    const none = F.noCost(SCENARIOS);
    const cards = F.finishCards([
      { vendor: 'B', name: 'B', cost: cost(200, 300) }, { vendor: 'N', name: 'N', cost: none }, { vendor: 'L', name: 'L', cost: cost(10, 10), rankLast: true }, { vendor: 'A', name: 'A', cost: cost(100, 400) },
    ], SCENARIOS, SCENARIOS[1]);
    check('finishCards: lowest low first, a card kept last after the priced ones, unpriced last', cards.map((c) => c.vendor).join() === 'A,B,L,N');
    check('finishCards: bars are a share of the highest estimate', cards[0].bar[SCENARIOS[0]].solid === 25 && cards[0].bar[SCENARIOS[0]].span === 75 && cards[3].bar[SCENARIOS[0]] === null);
    const fd = [...linesFor(['Frontdesk']).values()][0];
    const real = Object.fromEntries(SCENARIOS.map((C) => [C, lineCost(fd, C)]));
    check('finishCards: plans that match the page costs pass', !throws(() => F.finishCards([{ vendor: 'Frontdesk', name: 'Frontdesk', cost: real, calc: F.calcFromLedger(fd) }], SCENARIOS, SCENARIOS[1])));
    const wrong = { ...real, [SCENARIOS[0]]: { ...real[SCENARIOS[0]], low: real[SCENARIOS[0]].low + 1 } };
    check('finishCards: a page cost that differs from the calculator function by $1 fails the build', throws(() => F.finishCards([{ vendor: 'Frontdesk', name: 'Frontdesk', cost: wrong, calc: F.calcFromLedger(fd) }], SCENARIOS, SCENARIOS[1])));
    check('finishCards: plans for a custom number on a card with no cost fail the build', throws(() => F.finishCards([{ vendor: 'X', name: 'X', cost: none, calc: F.calcFromLedger(fd) }], SCENARIOS, SCENARIOS[1])));
    check('finishCards: two cards for one vendor fail the build', throws(() => F.finishCards([{ vendor: 'A', name: 'A', cost: cost(1, 1) }, { vendor: 'A', name: 'A2', cost: cost(2, 2) }], SCENARIOS, SCENARIOS[1])));
    check('finishCards: a default volume that is not priced fails the build', throws(() => F.finishCards([{ vendor: 'A', name: 'A', cost: cost(1, 1) }], SCENARIOS, 55)));

    // ribbons: a group of more than one is never "the" lowest
    check('ribbonFor: alone = lowest; in a group = one of the lowest; live wording when not lowest overall',
      F.ribbonFor('a', ['a'], ['b']) === 'Lowest cost, any type' && F.ribbonFor('a', ['a', 'c'], []) === 'One of the lowest, any type'
      && F.ribbonFor('b', ['a'], ['b']) === 'Lowest with live (human) answering' && F.ribbonFor('b', ['a'], ['b', 'c']) === 'One of the lowest with live (human) answering' && F.ribbonFor('z', ['a'], ['b']) === null);

    // card facts read from ledger terms
    check('trial/contract/Spanish marks', F.trialState('not stated') === 'unknown' && F.trialState('no trial') === 'no' && F.trialState('14 days') === 'yes'
      && F.contractState('month to month') === 'yes' && F.contractState('12 months') === 'no' && F.contractState('not stated') === 'unknown'
      && F.spanishState('Spanish, no extra cost') === 'yes' && F.spanishState('Spanish line $1.00 per call') === 'extra' && F.spanishState('20+ languages, Spanish not named') === 'unknown');

    // home page tiles
    const ai = T.tileFrom('/best-ai-receptionist/');
    const t = costTable();
    check('tileFrom AI page = lowest low among the candidates (CallCow does not count)', SCENARIOS.every((C) => ai.at[C] === Math.min(...candidates().map((v) => t[v][C].low))));
    check('tileFrom HVAC is a 12-month figure', T.tileFrom('/hvac-answering-service/').per === 'year' && T.tileFrom('/plumbing-answering-service/').per === 'month');
    check('tileFrom: a page with no figure returns null', T.tileFrom('/virtual-receptionist-cost/') === null);
    const pl = T.tileFrom('/plumbing-answering-service/');
    const okCards = [{ cost: Object.fromEntries(SCENARIOS.map((C) => [C, { low: pl.at[C], high: pl.at[C], computable: true }])) }];
    check('checkTile passes when the page lowest equals the tile', !throws(() => T.checkTile('/plumbing-answering-service/', okCards)));
    const offCards = [{ cost: Object.fromEntries(SCENARIOS.map((C) => [C, { low: pl.at[C] + 1, high: pl.at[C] + 1, computable: true }])) }];
    check('checkTile fails the build when the page lowest differs from the tile', throws(() => T.checkTile('/plumbing-answering-service/', offCards)));
    check('checkTile ignores a card kept last', !throws(() => T.checkTile('/plumbing-answering-service/', [...okCards, { rankLast: true, cost: Object.fromEntries(SCENARIOS.map((C) => [C, { low: 1, high: 1, computable: true }])) }])));
    // Home page -> comparison page hand-over of the picked call number (fragment #calls=N)
    const FB = { min: F.CUSTOM_MIN, max: F.CUSTOM_MAX }, HUB = '/best-small-business-answering-service/';
    check('hubHref: a fixed volume and a custom number go in the fragment', F.hubHref(HUB, 30, FB) === HUB + '#calls=30' && F.hubHref(HUB, 137, FB) === HUB + '#calls=137' && F.hubHref(HUB, 200, FB) === HUB + '#calls=200');
    check('hubHref: replaces an earlier fragment, never stacks one', F.hubHref(HUB + '#calls=30', 200, FB) === HUB + '#calls=200');
    check('hubHref: a bad number (empty, NaN, 0, 601, 2.5) gives the plain link', [NaN, 0, 601, 2.5, -4, Number('')].every((C) => F.hubHref(HUB, C, FB) === HUB));
    check('callsFromHash: reads #calls=N within the limits', F.callsFromHash('#calls=30', FB) === 30 && F.callsFromHash('#calls=137', FB) === 137 && F.callsFromHash('#calls=600', FB) === 600 && F.callsFromHash('#calls=1', FB) === 1);
    check('callsFromHash: ignores anything else (null)', ['', undefined, '#', '#calls=', '#calls=0', '#calls=601', '#calls=-5', '#calls=2.5', '#calls=abc', '#calls=30&x=1', '#x=calls=30', '#calls=99999', 'calls=30'].every((h) => F.callsFromHash(h, FB) === null));
    check('callsFromHash and hubHref agree for every number in range', Array.from({ length: F.CUSTOM_MAX }, (_, i) => i + 1).every((C) => F.callsFromHash(F.hubHref(HUB, C, FB).slice(HUB.length), FB) === C));
    void NOT_A_CANDIDATE;
  },
};
