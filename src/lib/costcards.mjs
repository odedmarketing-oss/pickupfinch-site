// Text and plan steps for the cost page's service cards (page #11, look rebuild 2026-12-23, Plan 213ip-130).
// Self-contained functions only, NO imports: their source text is copied into the page script, so the build and the
// reader's browser write the very same words and numbers (same rule as billmath.mjs, decision D67 A1).
// The amounts come from priceLine (billmath.mjs); tests/cases/costcards.mjs checks that the parts named here add up to it.

// The parts of one plan's bill: what is included, what runs over, what the extra costs. Same usage rules as priceLine.
export function billParts(p, C, B, cpu) {
  var used = p.unit === 'call' ? C : p.unit === 'minute' ? C * B * (p.factor || 1) : p.unit === 'credit' ? C * B * p.cpm : Math.ceil(C / cpu);
  var pool = p.pool || 0, over = Math.max(0, used - p.inc - pool);
  var packs = over > 0 && p.rule === 'packs' ? Math.ceil(over / p.pack.credits - 1e-9) : 0;
  return { used: used, inc: p.inc, pool: pool, over: over, packs: packs, extra: packs ? packs * p.pack.usd : over > 0 && p.rule === 'overage' ? over * p.over : 0 };
}

// One plain sentence: how the bill adds up. money and parts are passed in, so the function stays self-contained.
export function billText(p, C, B, cpu, parts) {
  var w = parts(p, C, B, cpu);
  var num = function (x) { return x.toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  var usd = function (x) { return '$' + x.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 3 }); };
  var units = { call: ['call', 'calls'], minute: ['minute', 'minutes'], unique: ['caller', 'callers'], credit: ['credit', 'credits'] }[p.unit];
  var unit = function (n) { return num(n) + ' ' + (n === 1 ? units[0] : units[1]); };
  if (w.packs) return usd(p.price) + (w.inc > 0 ? ' for ' + unit(w.inc) + ', plus ' : ' plus ') + num(w.packs) + (w.packs === 1 ? ' pack of ' : ' packs of ') + unit(p.pack.credits) + ' at ' + usd(p.pack.usd) + (w.packs === 1 ? '' : ' each');
  if (w.over > 0) return usd(p.price) + (w.inc + w.pool > 0 ? ' for ' + unit(w.inc + w.pool) + ', plus ' + num(w.over) + ' extra at ' : ' plus ' + unit(w.over) + ' at ') + usd(p.over) + (w.over === 1 ? '' : ' each');
  return usd(p.price) + ' for up to ' + unit(w.inc + w.pool) + '; you use ' + num(w.used);
}

// Is the estimate an upper limit? '' = no; else the reason, shown on the card. L = this service's entry in PLAN_LIMITS
// (billcalc.mjs explains each field), w = billParts of the plan used, cost = the estimate.
export function limitText(L, plans, w, cost) {
  if (!L) return '';
  var top = 0;
  for (var i = 0; i < plans.length; i++) if (plans[i].inc > top) top = plans[i].inc;
  if (L.next && cost > L.next && !(L.until && w.used > L.until)) return 'It sells larger plans that we do not price; one of them may cost less here';
  if (L.maybe && w.used > top) return 'It may sell larger plans; its plans page no longer shows prices, so we cannot check';
  if (L.packs && (w.packs > 1 || (w.inc === top && w.used <= L.packs))) return 'It sells bigger credit packs that cost less per credit, which we do not price';
  if (L.topup && w.used > L.topup) return 'It sells one-time top-ups whose minutes are not stated, so we do not price them; one may cost less here';
  if (L.low && w.used <= L.low) return 'Its ' + L.lowPlan + ' plan is left out because its included minutes are not stated; it may cost less here';
  return '';
}

// Why no plan can be priced at these numbers.
export function noPriceText(plans) {
  for (var i = 0; i < plans.length; i++) if (plans[i].rule !== 'stop') return 'Your calls need more than its largest published plan includes, and it does not publish a price for extra use';
  return 'Your calls need more than its largest published plan includes';
}

// The cheapest plan for C = 1 .. cmax: [{ tier, from, to }]. A service stays on its plan while that plan is still tied
// for cheapest. tier null = no plan can be priced there.
export function planSteps(plans, B, cpu, cmax, priceLine) {
  var out = [];
  for (var C = 1; C <= cmax; C++) {
    var r = priceLine(plans, C, B, cpu), t = r.best ? r.best.tier : null, last = out[out.length - 1];
    if (last && last.tier !== null && r.best) {
      for (var i = 0; i < plans.length; i++) if (plans[i].name === last.tier) {
        if (r.costs[i] != null && Math.round(r.costs[i] * 100) / 100 === r.best.cost) t = last.tier;
        break;
      }
    }
    if (last && last.tier === t) last.to = C; else out.push({ tier: t, from: C, to: C });
  }
  return out;
}

// One step in words: "1 to 44 calls: Starter".
export function stepText(s) {
  return (s.from === s.to ? s.from + (s.from === 1 ? ' call' : ' calls') : s.from + ' to ' + s.to + ' calls') + ': ' + (s.tier === null ? 'cannot be priced' : s.tier);
}
