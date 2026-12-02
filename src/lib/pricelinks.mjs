// "Vendor's pricing page" links under each vendor section (PR-UX1 row 3, Plan LATEST 208/208b).
// The link reuses a URL the page already cites for the vendor's prices (the table's Source column, or the plan's
// price quote on the AI page); nothing is typed by hand. The checked date is the one the table shows for that row.
import { fmtDate, checkedRange, lineOf } from './ledger.mjs';

const dateText = (first, last) => (first === last ? fmtDate(first) : `${fmtDate(first)} to ${fmtDate(last)}`);
const isPricingPath = (u) => /pricing|plans/i.test(new URL(u).pathname);

// What the link points at, in words. Only three shapes occur in the data: a pricing page, a #pricing section of a
// product page, and a home page that lists the prices. Anything else fails the build rather than get a wrong label.
// `owner` is already possessive: "Ruby's", or "ReceptionHQ's ReceptionistPlus".
export function linkText(owner, url) {
  const u = new URL(url);
  if (u.hash === '#pricing') return `${owner} pricing`;
  if (u.pathname === '/' && !u.hash) return `${owner} home page, where it lists its prices`;
  if (isPricingPath(url) && !u.hash) return `${owner} pricing page`;
  throw new Error(`pricelinks: no label for ${url}`);
}

// Ledger vendors (data/vendors.json): one link per URL that sources a plan's price field. A vendor sold as separate
// products with their own pricing (ReceptionHQ) gets one link per product, named after the product. Pass only the
// plans the page compares (the plumbing page shows ReceptionHQ ReceptionistPlus only).
export function ledgerPriceLinks(vendor, plans) {
  const ps = plans.filter((p) => p.vendor === vendor);
  const byUrl = new Map();
  for (const p of ps) {
    for (const s of p.sources) {
      if (s.field !== 'price') continue;
      if (!byUrl.has(s.url)) byUrl.set(s.url, []);
      if (!byUrl.get(s.url).includes(p)) byUrl.get(s.url).push(p);
    }
  }
  if (!byUrl.size) throw new Error(`pricelinks: ${vendor} has no price source`);
  return [...byUrl].map(([url, cited]) => {
    const lines = [...new Set(cited.map((p) => lineOf(p)))];
    const product = lines.length === 1 && lines[0] !== vendor ? lines[0].replace(`${vendor} `, '') : null;
    const r = checkedRange(cited);
    const owner = product ? `${vendor}'s ${product}` : `${vendor}'s`;
    // A plans page that sends visitors to a lead form first (the ledger's notes record it; AnswerForce, fact-check of
    // PR #31) is labelled for what a reader actually meets, not as a plain pricing page.
    const gated = cited.some((p) => /redirects to a lead form/.test(p.notes || ''));
    const text = gated ? `${owner} plans page (it asks for your details before it shows plans)` : linkText(owner, url);
    return { url, text, checked: dateText(r.first, r.last) };
  });
}

// AI receptionist vendors (data/ai-receptionist.json): the URLs quoted for plan prices. Where one of them is a pricing
// page, only pricing pages are linked; otherwise the page the prices were read on (a home page). Date = the latest
// date those quotes were read.
export function aiPriceLinks(row) {
  const byUrl = new Map();
  for (const p of row.plans) for (const s of p.sources) {
    if (!byUrl.has(s.url)) byUrl.set(s.url, []);
    byUrl.get(s.url).push(s.date);
  }
  if (!byUrl.size) throw new Error(`pricelinks: ${row.vendor} has no price source`);
  let urls = [...byUrl.keys()];
  if (urls.some(isPricingPath)) urls = urls.filter(isPricingPath);
  return urls.map((url) => {
    const d = byUrl.get(url).filter(Boolean).sort();
    if (!d.length) throw new Error(`pricelinks: ${row.vendor} price quote on ${url} has no date`);
    return { url, text: linkText(`${row.vendor}'s`, url), checked: dateText(d[0], d.at(-1)) };
  });
}
