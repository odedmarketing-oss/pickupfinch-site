// One date basis for the pages that price services from both the shared ledger (data/vendors.json) and the AI
// receptionist file (data/ai-receptionist.json): the cost calculator (#11) and AI vs human (#10). Same basis as the
// AI receptionist page (PR-UX3, Plan LATEST 210 deferred item 2): 'Prices checked' = the dates of the quotes each cost
// estimate uses (ledger: price, included amount and overage quotes; AI file: the plan quotes). Ledger-only pages keep
// the plans' checked_on, which is what their 'Prices checked' column shows (src/lib/dates.mjs).
import { plansFor } from './ledger.mjs';
import { aRow, candidates } from './aiproof.mjs';
import { liveLines } from './aivshuman.mjs';
import { priceQuoteDates } from './pricelinks.mjs';
import { datesOfCostInputs, datesIn } from './dates.mjs';

const aiFileVendors = () => candidates().filter((v) => aRow(v).billing.unit !== 'ledger');

// Every ledger plan those pages price: live lines, Abby Connect (priced all human and all AI), and the AI vendors whose
// prices sit in the ledger (Frontdesk, Abby Connect).
export function mixedLedgerPlans() {
  const ledgerAI = candidates().filter((v) => aRow(v).billing.unit === 'ledger');
  return [...new Set([...liveLines().flatMap(([, ps]) => ps), ...plansFor(['Abby Connect', ...ledgerAI])])];
}

export const mixedPriceDates = () => [
  ...priceQuoteDates(mixedLedgerPlans()),
  ...aiFileVendors().flatMap((v) => aRow(v).plans.flatMap((p) => p.sources.map((s) => s.date))),
];

// Every date carried by the services those pages show: the ledger plans' cost inputs (quotes and change log of the
// fields the estimate reads, see dates.mjs) and the AI rows.
export const mixedFactDates = () => [...datesOfCostInputs(mixedLedgerPlans()), ...aiFileVendors().flatMap((v) => datesIn(aRow(v)))];
