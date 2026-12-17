// The page reader has two copies: scripts/lib/page-reader.mjs here (used by scripts/ledger-date-refresh.mjs and
// scripts/factcheck-prepass.mjs) and the one in pickupfinch-ops scripts/ledger-match.mjs (Plan 213ii-12, Oded's A1,
// 2026-12-17). This test makes drift visible:
//  1. the date refresh keeps no reader code of its own;
//  2. a SHA-256 of the reader core (TOKEN, UA_SUFFIX, robotsOk, pdfText, EXTRACT, readPage) is pinned below, and
//     pickupfinch-ops scripts/ledger-match.test.mjs pins the same value. Change the reader here and this test fails
//     until the same change is made in ops and BOTH pins are updated to the new value in the same pair of PRs;
//  3. when PF_OPS_MATCHER names a checkout of ops scripts/ledger-match.mjs, the two cores are compared directly.
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const READER_CORE_SHA256 = 'cce3f102be9c52e8a4a03c31696ccdf632d10a43e2fd88aad1cf1be3513c0a2b';

const BLOCKS = [
  /^(?:export )?const TOKEN = .*$/m,
  /^const UA_SUFFIX = .*$/m,
  /^async function robotsOk\([\s\S]*?^\}$/m,
  /^function pdfText\([\s\S]*?^\}$/m,
  /^const EXTRACT = [\s\S]*?^\};$/m,
  /^async function readPage\([\s\S]*?^\}$/m,
];
export function readerCore(text) {
  return BLOCKS.map((re) => { const m = text.match(re); if (!m) throw new Error(`reader block not found: ${re}`); return m[0].replace(/^export /, ''); }).join('\n\n');
}
const sha = (s) => createHash('sha256').update(s).digest('hex');

export const readerdrift = {
  name: 'reader-drift',
  async run({ check }) {
    const lib = readFileSync('scripts/lib/page-reader.mjs', 'utf8');
    const refresh = readFileSync('scripts/ledger-date-refresh.mjs', 'utf8');
    let core = '';
    try { core = readerCore(lib); } catch (e) { check(`reader core can be read (${e.message})`, false); return; }
    check('date refresh imports the shared reader', /from '\.\/lib\/page-reader\.mjs'/.test(refresh));
    check('date refresh keeps no reader code of its own', !/function readPage|function robotsOk|function pdfText|const EXTRACT|PickupFinchLedgerCheck/.test(refresh));
    check(`reader core matches the pinned fingerprint (now ${sha(core)}); if you changed it on purpose, make the same change in pickupfinch-ops scripts/ledger-match.mjs and update the pin in BOTH repos`, sha(core) === READER_CORE_SHA256);
    const ops = process.env.PF_OPS_MATCHER;
    if (ops && existsSync(ops)) check('reader core is identical to the pickupfinch-ops copy', readerCore(readFileSync(ops, 'utf8')) === core);
  },
};
