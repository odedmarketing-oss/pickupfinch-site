// Pure cost math for the page #11 bill calculator. NO imports, and ONE self-contained function (priceLine): its source
// text is copied into the page script, so the build and the reader's browser run the very same code (decision D67 A1).
// Rules: data/cost-rules.md R1-R10 (one plan at one call volume), R12 (calculator).
// A plan is { name, unit, price, inc, over, rule, factor?, cpm?, pack?, pool? }:
//   unit    'minute' | 'call' | 'credit' | 'unique'  (what the plan counts)
//   inc     units included in the price (null = not stated)
//   over    price of one extra unit (null = not stated)
//   rule    'overage' (pay for extra units) | 'packs' (extra credits in whole packs) | 'stop' (plan must cover the usage)
//   factor  minute multiplier (Abby Connect: an AI minute bills half an Abby Minute)
//   cpm     credits per minute; pack { credits, usd }; pool = free overage units (Frontdesk)
// C = calls a month, B = billed minutes per call, cpu = calls per unique customer (Goodcall).
// Returns { best, costs }: costs[i] is plan i's cost (null = not computable), best the cheapest computable plan
// rounded to cents; on a tie the plan with more included units wins.

export function priceLine(plans, C, B, cpu) {
  const one = (p) => {
    if (p.price == null || p.inc == null) return null;
    const used = p.unit === 'call' ? C
      : p.unit === 'minute' ? C * B * (p.factor ?? 1)
      : p.unit === 'credit' ? C * B * p.cpm
      : Math.ceil(C / cpu);
    const over = Math.max(0, used - p.inc - (p.pool ?? 0));
    if (over === 0) return p.price;
    if (p.rule === 'overage') return p.over == null ? null : p.price + over * p.over;
    if (p.rule === 'packs') return p.price + Math.ceil(over / p.pack.credits - 1e-9) * p.pack.usd;
    return null;
  };
  let best = null;
  const costs = plans.map((p) => {
    const v = one(p);
    if (v != null) {
      const cost = Math.round(v * 100) / 100;
      if (!best || cost < best.cost || (cost === best.cost && p.inc > best.inc)) best = { cost, tier: p.name, inc: p.inc };
    }
    return v;
  });
  return { best, costs };
}

export const planCost = (p, C, B, cpu) => priceLine([p], C, B, cpu).costs[0];
export const bestPlan = (plans, C, B, cpu) => priceLine(plans, C, B, cpu).best;
