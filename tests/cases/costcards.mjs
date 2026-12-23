// src/lib/costcards.mjs: the words on the cost page's cards must add up to the calculator's own amount.
const T = await import('../../src/lib/costcards.mjs');
const M = await import('../../src/lib/billmath.mjs');
const B = await import('../../src/lib/billcalc.mjs');

export const costcards = {
  name: 'costcards',
  async run({ check }) {
    const cents = (x) => Math.round(x * 100) / 100;
    const vols = [1, 12, 30, 40, 100, 200, 333, 400, 600], mins = [0.5, 1, 2, 2.25, 3, 5, 10];
    let bad = [], n = 0;
    for (const l of B.LINES) for (const C of vols) for (const m of mins) {
      const b = M.priceLine(l.plans, C, m, 1).best;
      if (!b) continue;
      const p = l.plans.find((x) => x.name === b.tier), w = T.billParts(p, C, m, 1);
      n++;
      if (cents(p.price + w.extra) !== b.cost) bad.push(`${l.name} at ${C} x ${m}: ${p.price} + ${w.extra} is not ${b.cost}`);
    }
    check(`parts add up to the calculator's amount (${n} cases)`, n > 1000 && bad.length === 0, bad.slice(0, 5).join('; '));
    const minute = { name: 'm', unit: 'minute', price: 100, inc: 50, over: 2, rule: 'overage' };
    const text = (p, C, m) => T.billText(p, C, m, 1, T.billParts);
    check('text: extra minutes', text(minute, 30, 2) === '$100 for 50 minutes, plus 10 extra at $2 each', text(minute, 30, 2));
    check('text: inside the plan', text(minute, 20, 2) === '$100 for up to 50 minutes; you use 40', text(minute, 20, 2));
    check('text: nothing included', text({ ...minute, inc: 0, price: 49, over: 2.99 }, 30, 2) === '$49 plus 60 minutes at $2.99 each', text({ ...minute, inc: 0, price: 49, over: 2.99 }, 30, 2));
    const credit = { name: 'k', unit: 'credit', price: 49, inc: 2000, rule: 'packs', cpm: 15, pack: { credits: 500, usd: 20 } };
    check('text: credit packs', text(credit, 100, 2) === '$49 for 2,000 credits, plus 2 packs of 500 credits at $20 each', text(credit, 100, 2));
    check('text: a tenth-of-a-cent rate is not rounded', /\$2\.995 each$/.test(text({ ...minute, over: 2.995 }, 30, 2)), text({ ...minute, over: 2.995 }, 30, 2));
    check('no price: limit reached and rate not stated are told apart', /largest published plan/.test(T.noPriceText([{ rule: 'stop' }])) && /does not publish/.test(T.noPriceText([{ rule: 'overage' }])));
    const top = [{ inc: 100 }, { inc: 500 }], lim = (L, w, cost = 1) => T.limitText(L, top, { packs: 0, ...w }, cost);
    check('limit: larger plan, only when our figure is above its price', lim({ next: 900 }, { used: 600 }, 900) === '' && /larger plans/.test(lim({ next: 900 }, { used: 600 }, 900.01)) && lim({ next: 900, until: 700 }, { used: 701 }, 999) === '' && lim(undefined, { used: 999 }, 9999) === '');
    check('limit: unreadable plans page, only past our last plan', lim({ maybe: true }, { used: 500 }) === '' && /may sell/.test(lim({ maybe: true }, { used: 501 })));
    check('limit: credit packs, from the second one or below the mark on the biggest plan', lim({ packs: 400 }, { used: 150, inc: 100, packs: 1 }) === '' && /packs/.test(lim({ packs: 400 }, { used: 150, inc: 100, packs: 2 })) && /packs/.test(lim({ packs: 400 }, { used: 400, inc: 500 })) && lim({ packs: 400 }, { used: 401, inc: 500 }) === '');
    check('limit: top-ups and the unpriceable small plan', /top-ups/.test(lim({ topup: 300 }, { used: 301 })) && lim({ topup: 300 }, { used: 300 }) === '' && /E plan/.test(lim({ low: 50, lowPlan: 'E' }, { used: 50 })) && lim({ low: 50, lowPlan: 'E' }, { used: 51 }) === '');
    check('text: a plan with no credits included', text({ ...credit, price: 0, inc: 0 }, 10, 2) === '$0 plus 1 pack of 500 credits at $20', text({ ...credit, price: 0, inc: 0 }, 10, 2));
    const diff = B.LINES.filter((l) => JSON.stringify(T.planSteps(l.plans, B.B_DEFAULT, 1, 600, M.priceLine)) !== JSON.stringify(B.steps(l)));
    check('plan steps: same as billcalc steps() for every service', diff.length === 0, diff.map((l) => l.name).join());
    const src = [T.billParts, T.billText, T.noPriceText, T.planSteps, T.stepText].map((f) => new Function(`return (${f.toString()});`)());
    const line = B.LINES[0];
    check('script copy: the source text answers like the module', src[1](line.plans[0], 100, 2.25, 1, src[0]) === T.billText(line.plans[0], 100, 2.25, 1, T.billParts) && JSON.stringify(src[3](line.plans, 3, 1, 600, M.priceLine)) === JSON.stringify(T.planSteps(line.plans, 3, 1, 600, M.priceLine)));
  },
};
