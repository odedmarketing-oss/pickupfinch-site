# Cost rules: est. monthly cost per scenario

Status: APPROVED by Oded 2026-11-29 (decisions 1D, 6A, 7A; Plan LATEST 58). Inputs: data/vendors.json and data/assumptions.json. Same rules on #1, #3, #4 and #11.

Notation: C = calls per month (scenario), B = billed minutes per call, P = monthly price, I = included minutes or calls, O = overage rate.

## Billed minutes per call (all per-minute rules)
B is a RANGE, B_low = 2.0 and B_high = 2.5, from two vendor sources in assumptions.json. Every cost is computed at both ends and shown as a range ("$X to $Y"). No rounding formula is applied to the average: the two sources are already billed or receptionist minutes per call. Each vendor's rounding rule is shown in its own column. Vendors that round up to the whole minute (AnswerConnect, AnswerForce, Ruby) may cost more than the range in practice; the page says so. So may vendors that bill time outside the receptionist's talk time: Abby Connect (ring time), Moneypenny (wrap-up 'in some cases', capped at 180 seconds a call), MAP Communications and notifyMD (after-call work), Ruby (after-call work and hold time, decision D37, 2026-11-30), AnswerConnect (after-call work, hold time and patch time) and AnswerForce (other work done for you, hold time and patch time; both from their AnywhereWorks terms, decision D47, 2026-12-01); the pages say so.

## R1 Per minute (live): PATLive, AnswerConnect, AnswerForce, SAS (priced tiers), Ruby, Moneypenny, ReceptionHQ MyAssistant and MyDiary (billed by the exact second, so no round-up)
Tier cost at B: P + max(0, C x B - I) x O. If O is not stated and C x B > I, that tier is not computable at that scenario.
Vendor cost = the cheapest computable tier, taken separately at B_low and B_high. The tier name is shown. The ledger holds every priced plan up to 6,000 minutes or 600 calls a month and the next one above (missing-facts sweep, 2026-12-23), because the calculator goes that far. Ruby's overage rates and larger plans come from its help center; its pricing page prints neither. SAS Economy uses I = 0: it states no included minutes, and its help article's advice (up to 74 minutes a month) fits only if every minute is charged [Likely].

## R2 Per call: Smith.ai, ReceptionHQ MessageExpress and ReceptionistPlus
Tier cost: P + max(0, C - I) x O_call. No B needed. Pay-as-you-go tiers use I = 0. Note shown: per-call minute cap not stated. MessageExpress is message-taking only (transfers sit under ReceptionistPlus), so it is labelled as not like-for-like wherever it is shown.

## R3 Flat AI with included minutes: Frontdesk
R1 with O = credits per minute x credit value (25 x $0.01 = $0.25). The annual price is shown beside it, not used.
Included overage pool (decision D22 A1, Oded, 2026-11-30): the plan carries 1,000 overage credits a month, so the first 40 minutes above I cost nothing extra (field overage_credit_pool_minutes = 1,000 / 25). Tier cost = P + max(0, C x B - I - 40) x O. Auto-reload credits ($10 for 1,000) cost the same $0.25 a minute; they are bought in $10 blocks and never expire, so a month's card charge can run up to $9.75 above the estimate, with the rest carried forward.

## R4 Abby Minutes (mixed human/AI): Abby Connect
Abby Minutes per call = B x (1 - s) + B x s x 0.5, where s = abby_ai_share. Per decision 1D (Oded, 2026-11-29) Abby is computed at both ends: s = 0 (all human) and s = 1 (all AI, half an Abby Minute per minute). Tier cost = P + max(0, C x that - I) x O, with O the per-Abby-Minute rate in the plan table of Abby's terms (since 2026-12-23): Starter $3.29, Essential $3.29, Professional $2.99, Growth $2.76. Before that date O was derived as P / I, because abby.com/pricing prints no rate (decision D2, Oded, 2026-11-30). Prices and included minutes come from the pricing page only. Abby's range runs from all-AI at B_low (lowest) to all-human at B_high (highest), each the cheapest computable tier; the page labels both ends ("all AI" / "all human"). R6 compares vendors using these two ends.

## R5 Not computable (shown with the reason, never a guess)
- price_status not_published (Nexa)
- included amount not stated (no plan since 2026-12-23)
- a tier whose overage is not stated, when C x B exceeds I (no plan since 2026-12-23)

## R6 Comparing vendors (verdict slots)
Vendor A is called cheaper than vendor B only if A's high cost is below B's low cost. If the ranges overlap, the page shows "similar cost" and a verdict slot names both. A slot needs at least 2 computable candidates. ReceptionHQ MessageExpress (message-taking only) is shown in tables with its label but is never a verdict candidate (decision 7A).

## Always excluded (see assumptions.json)
Setup fees (own column), taxes, unpriced fees, patch/transfer fees, Spanish add-ons, free short-call allowances, annual prepay.

## AI receptionist billing (page #9; decisions D55, D56, Claude delegated, 2026-12-01)
Inputs: data/ai-receptionist.json, data/assumptions.json; Frontdesk and Abby Connect from data/vendors.json. Engine: src/lib/aiproof.mjs. Units at C calls: per call = C; per minute = C x B; per credit = C x B x credits per minute; per unique customer = C / calls per customer, rounded up.

## R7 Plan must cover the usage (no overage rate): Rosie (moves you up a plan), BotNira (stops at the limit)
Tier cost = P only if the usage fits the included minutes; otherwise that tier is skipped. Above the largest tier: not computable. BotNira top-ups are not used (only a $125 to $5,499 range is published, not their minutes). Rounding up per call can push usage over a limit; where an estimate uses a plan's minutes exactly, the page says so.

## R8 Per unique customer: Goodcall
Unique customers = C / calls per customer (assumptions.json calls_per_unique_customer: 1 = every call a different person, the high end; 1.5 = Goodcall's own 'About 150 calls' per 100 customers, the low end), rounded up. Tier cost = P + max(0, U - I) x O.

## R9 Credits with packs: ServiceAgent, Dapta
Credits used = C x B x credits per minute (ServiceAgent 15, Dapta 333). Tier cost = P + extra credits bought in whole packs: ServiceAgent seven sizes, 500 credits for $20 to 100,000 for $1,999, the cheapest mix that covers the extra use (its page states the smallest and largest; the five between were read from its own calculator on 2026-12-23, and its plan builder combines packs the same way); Dapta $1 per 1,000 credits (its terms). ServiceAgent's free Launch plan (no credits) is a tier. Monthly (not yearly) prices.

## R10 Abby Connect, all AI
Abby Minutes = C x B x 0.5 at both ends of B (an AI minute bills half an Abby Minute); cheapest computable tier with the overage rate from R4.

## Verdict candidates on page #9
CallCow is shown with its cost but is never a verdict candidate: its blog says it runs on the customer's own Twilio account, while its homepage lists a dedicated number in the plan, so whether its price covers phone charges is unclear. Setup fees (AgentZap $499) stay in their own column, not in the monthly cost.

## AI vs human (page #10; decisions D61, D62, D63, Claude delegated, 2026-12-01)
Inputs: data/ai-vs-human.json, data/assumptions.json (in_house_receptionist), data/ai-receptionist.json, data/vendors.json. Engine: src/lib/aivshuman.mjs. Three ways to answer the phone are compared at the same scenarios:
- AI receptionists: the page #9 verdict candidates and costs (R7-R10; CallCow never a candidate).
- Live answering services: every shared-ledger line marked live (R1-R5), except ReceptionHQ MessageExpress (message-taking only, decision 7A), plus Abby Connect priced all human (R4 with AI share 0 at both ends of B). A line not computable at every scenario is left out. A live line from a vendor that also sells an AI receptionist is named "(human receptionists)" (Smith.ai).
- In-house receptionist (R11 below).
Each type shows its R6 lowest group and its highest estimate; the overall lowest is R6 across both service types and the in-house estimate.

## R11 In-house receptionist
Monthly cost = BLS OEWS annual median wage (Receptionists and Information Clerks, 43-4171) x benefits factor / 12, rounded to the dollar. Benefits factor from BLS ECEC (private industry, office and administrative support occupations), as a range: low = total compensation / (wages + paid leave), because the OEWS wage may already include pay for leave; high = total compensation / wages. The same at any call volume; one person, full time. Left out: hiring, training, equipment, phone line, overtime, and cover for evenings, weekends, breaks and leave. The 25th and 75th percentile wages are printed beside it, not used.

## R12 Bill calculator (page #11; decisions D65-D68, Claude delegated, 2026-12-01)
Inputs: the same plans as R1-R10 (data/vendors.json, data/ai-receptionist.json) reshaped by src/lib/billcalc.mjs; math in src/lib/billmath.mjs (priceLine), which the page script runs as copied source text. The reader sets calls a month C (1 to 600) and billed minutes per call B (0.5 to 10); default C 100 and B 2.25 (midpoint of the approved 2.0 to 2.5 range). Goodcall counts one call per unique customer in the calculator (the higher estimate). Per service: the cheapest computable plan at (C, B), tie to the plan with more included; a service with no computable plan shows "not computable". The static grid (10, 25, 50, 100, 200, 400 calls) is a range: B_LOW with the vendor's own calls per customer to B_HIGH with one per customer; R6 decides the lowest group. Plan steps list the cheapest plan for C = 1 to 600 at B 2.25 and keep the current plan while it is tied for cheapest. The rounding table shows each ledger billing quote and what a 130-second example call bills as under the ledger rounding step (an example, not an average). Not priced: Posh (not in the ledger), ReceptionHQ MessageExpress (message-taking only), CallCow (own Twilio account), Nexa (no published price). Tests cross-check billcalc against the R1-R10 engines for every service at 19 volumes at both ends.
