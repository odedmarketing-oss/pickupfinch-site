// Self-test: every rule must fail a bad page and pass a good one. Run: npm test
// Fixtures are built in a temp folder and never reach dist/ or the live site.
import { html, makeSite, run, runAsync, expectRun, check, summary } from './lib.mjs';
import { dist } from './cases/dist.mjs';
import { schema } from './cases/schema.mjs';
import { duplicates } from './cases/duplicates.mjs';
import { links } from './cases/links.mjs';
import { costs } from './cases/costs.mjs';
import { proof } from './cases/proof.mjs';
import { season } from './cases/season.mjs';
import { pmproof } from './cases/pmproof.mjs';
import { dentalproof } from './cases/dentalproof.mjs';
import { legalproof } from './cases/legalproof.mjs';
import { aiproof } from './cases/aiproof.mjs';
import { aivshuman } from './cases/aivshuman.mjs';
import { billcalc } from './cases/billcalc.mjs';
import { costcards } from './cases/costcards.mjs';
import { indexnow } from './cases/indexnow.mjs';
import { consent } from './cases/consent.mjs';
import { dates } from './cases/dates.mjs';
import { finder } from './cases/finder.mjs';
import { emergencyproof } from './cases/emergencyproof.mjs';
import { afterhoursproof } from './cases/afterhoursproof.mjs';
import { remoteproof } from './cases/remoteproof.mjs';
import { medicalproof } from './cases/medicalproof.mjs';
import { contractorproof } from './cases/contractorproof.mjs';
import { ledgerage } from './cases/ledgerage.mjs';
import { ledgerdates } from './cases/ledgerdates.mjs';
import { prepass } from './cases/prepass.mjs';
import { readerdrift } from './cases/readerdrift.mjs';
import { scanpages } from './cases/scanpages.mjs';
import { lastmod } from './cases/lastmod.mjs';

const cases = [dist, schema, duplicates, links, costs, proof, season, pmproof, dentalproof, legalproof, aiproof, aivshuman, billcalc, costcards, indexnow, consent, dates, finder, emergencyproof, contractorproof, afterhoursproof, remoteproof, medicalproof, ledgerage, ledgerdates, prepass, readerdrift, scanpages, lastmod];
const only = process.argv[2];
for (const c of cases) {
  if (only && c.name !== only) continue;
  console.log(c.name);
  await c.run({ html, makeSite, run, runAsync, expectRun, check });
}
process.exit(summary() ? 1 : 0);
