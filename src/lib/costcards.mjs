// Text and plan steps for the cost page's service cards (page #11, look rebuild 2026-12-23, Plan 213ip-130).
// Self-contained functions only, NO imports: their source text is copied into the page script, so the build and the
// reader's browser write the very same words and numbers (same rule as billmath.mjs, decision D67 A1).
// The amounts come from priceLine (billmath.mjs); tests/cases/costcards.mjs checks that the parts named here add up to it.

// The parts of one plan's bill: what is included, what runs over, what the extra costs. Same usage rules as priceLine.
export function billParts(p, C, B, cpu) {
  var used = p.unit === 'call' ? C : p.unit === 'minute' ? C * B * (p.factor || 1) : p.unit === 'credit' ? C * B * p.cpm : Math.ceil(C / cpu);
  var pool = p.pool || 0, over = Math.max(0, used - p.inc - pool);
  if (!(over > 0) || p.rule !== 'packs') return { used: used, inc: p.inc, pool: pool, over: over, packs: null, extra: over > 0 && p.rule === 'overage' ? over * p.over : 0 };
  // the cheapest mix of whole packs, as in priceLine: least[i] = lowest price of at least i smallest packs, pick[i] = its last pack
  var u = p.packs[0].credits, n = Math.ceil(over / u - 1e-9), least = [0], pick = [];
  for (var i = 1; i <= n; i++) {
    least[i] = Infinity;
    for (var k = 0; k < p.packs.length; k++) {
      var c = p.packs[k].usd + least[Math.max(0, i - p.packs[k].credits / u)];
      if (c < least[i]) { least[i] = c; pick[i] = k; }
    }
  }
  var count = p.packs.map(function () { return 0; });
  for (var j = n; j > 0; j -= p.packs[pick[j]].credits / u) count[pick[j]]++;
  var mix = [];
  for (var q = p.packs.length - 1; q >= 0; q--) if (count[q]) mix.push({ n: count[q], credits: p.packs[q].credits, usd: p.packs[q].usd });
  return { used: used, inc: p.inc, pool: pool, over: over, packs: mix, extra: least[n] };
}

// One plain sentence: how the bill adds up. money and parts are passed in, so the function stays self-contained.
export function billText(p, C, B, cpu, parts) {
  var w = parts(p, C, B, cpu);
  var num = function (x) { return x.toLocaleString('en-US', { maximumFractionDigits: 4 }); };
  var usd = function (x) { return '$' + x.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 3 }); };
  var units = { call: ['call', 'calls'], minute: ['minute', 'minutes'], unique: ['caller', 'callers'], credit: ['credit', 'credits'] }[p.unit];
  var unit = function (n) { return num(n) + ' ' + (n === 1 ? units[0] : units[1]); };
  if (w.packs) {
    var list = w.packs.map(function (k) { return num(k.n) + (k.n === 1 ? ' pack of ' : ' packs of ') + unit(k.credits) + ' at ' + usd(k.usd) + (k.n === 1 ? '' : ' each'); });
    return usd(p.price) + (w.inc > 0 ? ' for ' + unit(w.inc) + ', plus ' : ' plus ') + (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);
  }
  if (w.over > 0) return usd(p.price) + (w.inc + w.pool > 0 ? ' for ' + unit(w.inc + w.pool) + ', plus ' + num(w.over) + ' extra at ' : ' plus ' + unit(w.over) + ' at ') + usd(p.over) + (w.over === 1 ? '' : ' each');
  return usd(p.price) + ' for up to ' + unit(w.inc + w.pool) + '; you use ' + num(w.used);
}

// Is the estimate an upper limit? '' = no; else the reason, shown on the card. L = this service's entry in PLAN_LIMITS
// (billcalc.mjs explains each field), w = billParts of the plan used, cost = the estimate.
export function limitText(L, w, cost) {
  if (!L) return '';
  if (L.next && cost > L.next) return 'It sells larger plans that we do not price; one of them may cost less here';
  if (L.topup && w.used > L.topup) return 'It sells one-time top-ups whose minutes are not stated, so we do not price them; one may cost less here';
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
