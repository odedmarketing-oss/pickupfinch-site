# Cost rules: est. monthly cost per scenario

Status: PROPOSED 2026-11-29, waiting for Oded's OK. Inputs: data/vendors.json (ledger) and data/assumptions.json. Same rules on #1, #3, #4 and #11.

Notation: C = calls per month (scenario), M = minutes per call (assumption), P = monthly price, I = included minutes or calls, O = overage rate.

## R1 Per minute (live or AI): PATLive, AnswerConnect, SAS (priced tiers), Ruby, Moneypenny
1. Billed minutes per call: B = ceil(M x 60 / inc) x inc / 60, where inc = billing_increment_seconds.
2. If the increment is not stated: show a range, low = exact seconds (B = M), high = rounded up to the minute (B = ceil(M)). Label: "billing rounding not stated".
3. Monthly minutes: U = C x B.
4. Cost per tier = P + max(0, U - I) x O.
5. If U > I and O is not stated, that tier is not computable. The vendor's cost = cheapest computable tier; the tier name is shown.

## R2 Per call: Smith.ai
Cost per tier = P + max(0, C - I) x O_call. Note shown when the vendor states no per-call minute cap.

## R3 Flat AI with included minutes: Frontdesk
Same as R1, with O = credits per minute x credit value (25 x $0.01 = $0.25). Annual price shown beside it, not used.

## R4 Abby Minutes (mixed human/AI): Abby Connect
1. Abby Minutes per call = B_human x (1 - s) + B_ai x s x 0.5, where s = abby_ai_share.
2. U = C x that. Overage rate = P / I (from "Overage is billed at your plan's Abby Minute rate") [Likely reading].
3. Cost per tier = P + max(0, U - I) x P / I. Rounding not stated, so R1 step 2 range applies.

## R5 Not computable (shown with the reason, never a guess)
- price_status not_published or not_retrievable (Nexa, AnswerForce)
- from_price with no tier sizes (ReceptionHQ all plans; MessageExpress also says calls are included per tier without sizes)
- included amount not stated (SAS Economy)
- every tier needs overage and none is stated (Ruby, Moneypenny above their largest listed tier)

## Always excluded (see assumptions.json)
Setup fees (own column), taxes, unpriced fees, patch/transfer fees, Spanish add-ons, free short-call allowances, annual prepay.
