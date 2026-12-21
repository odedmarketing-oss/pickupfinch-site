// "From $X" figures for the home page tiles (skill page-ux.md U2; Plan LATEST 213bp item A1): for each comparison
// page, the lowest low-end estimate among the services that page prices, at each fixed call volume. The home page
// names no service (U12), so only the figure is shown.
// Each page computes its own costs; this file computes the same minimum from the same data and engines, and every
// page calls checkTile() with its own cards, so the build fails if the home page would show a figure the page does not.
import { SCENARIOS, linesFor, lineCost } from './ledger.mjs';
import { flexRow, seasonalCurve, monthlyCalls, annualRange } from './season.mjs';
import { costTable, candidates } from './aiproof.mjs';
import { aiTable, liveTable, typeSummary } from './aivshuman.mjs';

const RP = 'ReceptionHQ ReceptionistPlus';
// Vendor sets of the pages priced from the shared ledger; rhq = the one ReceptionHQ line the page prices.
const LEDGER_PAGES = {
  '/plumbing-answering-service/': { vendors: ['PATLive', 'Frontdesk', 'Abby Connect', 'AnswerForce', 'Specialty Answering Service', 'ReceptionHQ', 'AnswerConnect'], rhq: RP },
  '/property-management-answering-service/': { vendors: ['Frontdesk', 'ReceptionHQ', 'PATLive', 'Specialty Answering Service', 'MAP Communications', 'AnswerConnect', 'Abby Connect', 'Ruby', 'Nexa'], rhq: RP },
  '/dental-answering-service/': { vendors: ['Frontdesk', 'MAP Communications', 'notifyMD', 'Specialty Answering Service', 'AnswerConnect', 'Abby Connect', 'Ruby', 'Nexa'], rhq: null },
  '/legal-intake-service/': { vendors: ['Frontdesk', 'MAP Communications', 'Specialty Answering Service', 'PATLive', 'AnswerForce', 'AnswerConnect', 'ReceptionHQ', 'Abby Connect', 'Ruby', 'Smith.ai', 'Nexa'], rhq: 'ReceptionHQ MyAssistant' },
  // Added 2026-12-21 (Oded: every home tile shows a figure; new tile for the main comparison). Vendor sets = each page's VENDORS.
  '/contractor-answering-service/': { vendors: ['PATLive', 'AnswerForce', 'AnswerConnect', 'Abby Connect', 'Ruby', 'Smith.ai', 'Specialty Answering Service', 'Nexa', 'Frontdesk', 'ReceptionHQ', 'Moneypenny', 'MAP Communications'], rhq: 'ReceptionHQ MyDiary' },
  '/medical-answering-service/': { vendors: ['notifyMD', 'PATLive', 'AnswerForce', 'Specialty Answering Service', 'Ruby', 'MAP Communications', 'AnswerConnect', 'Abby Connect', 'Moneypenny', 'Frontdesk'], rhq: null },
  '/emergency-answering-service/': { vendors: ['PATLive', 'Specialty Answering Service', 'AnswerConnect', 'ReceptionHQ', 'Smith.ai', 'Frontdesk', 'AnswerForce', 'Nexa', 'Ruby', 'Moneypenny', 'Abby Connect', 'MAP Communications'], rhq: RP },
  '/best-small-business-answering-service/': { vendors: ['Abby Connect', 'AnswerConnect', 'PATLive', 'ReceptionHQ', 'Frontdesk', 'Ruby', 'Moneypenny', 'Smith.ai', 'Specialty Answering Service'], rhq: RP },
};
const HVAC = { vendors: ['PATLive', 'Abby Connect', 'Frontdesk', 'AnswerConnect', 'ReceptionHQ', 'AnswerForce', 'Specialty Answering Service', 'Nexa'], rhq: RP };
const pageLines = ({ vendors, rhq }) => [...linesFor(vendors)].filter(([k]) => !k.startsWith('ReceptionHQ') || k === rhq);
const min = (a) => { if (!a.length) throw new Error('tilefrom: nothing priced'); return Math.min(...a); };

function ledgerTile(set) {
  // the services a page prices: lines computable at every fixed volume
  const priced = pageLines(set).map(([, ps]) => Object.fromEntries(SCENARIOS.map((C) => [C, lineCost(ps, C)]))).filter((c) => SCENARIOS.every((C) => c[C].computable));
  return Object.fromEntries(SCENARIOS.map((C) => [C, min(priced.map((c) => c[C].low))]));
}
function hvacTile() {
  const { curve } = seasonalCurve();
  const lines = pageLines(HVAC).filter(([, ps]) => ps.some((p) => p.price_usd_per_month != null));
  return Object.fromEntries(SCENARIOS.map((S) => {
    const calls = monthlyCalls(S, curve);
    const lows = lines.map(([, ps]) => { const f = flexRow(ps[0].vendor); return annualRange(ps, calls, f.resize_model, { maxPerDay: f.daily_interactions_max }); }).filter((y) => y.computable).map((y) => y.resize.low);
    return [S, min(lows)];
  }));
}
function aiTile() {
  const t = costTable();
  return Object.fromEntries(SCENARIOS.map((C) => [C, min(candidates().map((v) => t[v][C].low))]));
}
function vsTile() {
  const ai = aiTable(), live = liveTable();
  return Object.fromEntries(SCENARIOS.map((C) => [C, Math.min(typeSummary(ai, C).floor, typeSummary(live, C).floor)]));
}

// { per: 'month' | 'year', at: { [C]: amount } } for a page path; null for a page with no such figure.
export function tileFrom(path) {
  if (LEDGER_PAGES[path]) return { per: 'month', at: ledgerTile(LEDGER_PAGES[path]) };
  if (path === '/hvac-answering-service/') return { per: 'year', at: hvacTile() };
  if (path === '/best-ai-receptionist/') return { per: 'month', at: aiTile() };
  if (path === '/ai-receptionist-vs-human-receptionist/') return { per: 'month', at: vsTile() };
  return null;
}

// Called by each page with its finished cards: the tile figure must equal the lowest low estimate on the page's own
// cards (cards that cannot be priced, and cards kept last because their price leaves out a cost, do not count).
export function checkTile(path, cards) {
  const t = tileFrom(path);
  if (!t) throw new Error(`tilefrom: no tile figure defined for ${path}`);
  for (const C of SCENARIOS) {
    const own = min(cards.filter((c) => c.cost[C].computable && !c.rankLast).map((c) => c.cost[C].low));
    if (own !== t.at[C]) throw new Error(`tilefrom: ${path} at ${C} calls: the home tile would say ${t.at[C]}, the page's lowest card says ${own}`);
  }
}
