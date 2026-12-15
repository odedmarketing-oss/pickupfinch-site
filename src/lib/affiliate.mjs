// Affiliate links and disclosure text (Plan T13; wording DECIDED BY ODED 2026-12-12, 213hf-5; look A1, 213hf-3).
// One source for every page: a card gets a paid button only if its vendor is in data/affiliates.json, and a page shows
// the disclosure top line (instead of the funding note) only if at least one of its cards has a paid button.
// Order and costs never read this file: finishCards() ranks cards before the link is attached.
import affFile from '../../data/affiliates.json' with { type: 'json' };
import hostsFile from '../../data/affiliate-hosts.json' with { type: 'json' };

// An entry is "host" or "host?param" (the link must carry that query parameter); same rule as scripts/lib/site.mjs affUrlMatches.
const hostOk = (u) => { const url = new URL(u); const h = url.hostname.toLowerCase(); return hostsFile.hosts.some((x) => { const [host, param] = x.split('?'); return (h === host || h.endsWith('.' + host)) && (!param || [...url.searchParams.keys()].some((k) => k.toLowerCase() === param.toLowerCase())); }); };
for (const [v, a] of Object.entries(affFile.vendors)) {
  if (!/^https:\/\//.test(a.url) || !a.text) throw new Error(`affiliates.json: ${v} needs an https url and a button text`);
  if (!hostOk(a.url)) throw new Error(`affiliates.json: ${v} url host is not in data/affiliate-hosts.json (CI gate, Plan T22)`);
  if (!a.name || !a.program_name) throw new Error(`affiliates.json: ${v} needs a name and a program_name (shown on /affiliate-disclosure/)`);
}

// The vendors that pay us, for /affiliate-disclosure/ (Oded A2, 2026-12-14, Plan 213hk-12): built from this file, so the page can never fall behind.
export const AFF_VENDORS = Object.values(affFile.vendors).map((a) => ({ name: a.name, program: a.program_name, title: a.affiliate_title ?? null }));

export const affOf = (vendor) => affFile.vendors[vendor] ?? null;
export const hasAff = (cards) => cards.some((c) => c.aff);
export const AFF_TOP = 'PickupFinch earns a commission when you sign up through some links on this page. Vendors can’t pay for their place or rating.';
export const AD_TAG = 'Ad';
export const AFF_CARD = 'We earn a commission if you sign up through this link.';
export const AFF_REL = 'sponsored nofollow noopener';
