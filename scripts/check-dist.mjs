// Pre-publish gate. Reads ./dist and fails on rule breaks. Never edits anything.
// Rules from Project Plan: Ahrefs 8 static-site problems, title/meta limits, disclosure, rel=sponsored,
// no experience claims on research pages, tables in HTML, real 404 page.
// Usage: node scripts/check-dist.mjs [--dist dist] [--hosts data/affiliate-hosts.json]
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, loadSite, loadAffiliateHosts, hostMatches } from './lib/site.mjs';
import { disclosureProblems } from './lib/disclosure.mjs';
import { checkSchema } from './lib/schema.mjs';

const args = parseArgs(process.argv.slice(2), { dist: 'dist', hosts: 'data/affiliate-hosts.json' });
const DIST = args.dist;
const fails = [];
const warns = [];
const fail = (page, msg) => fails.push(`${page}: ${msg}`);

let files, pages, AFFILIATE_HOSTS;
try {
  ({ files, pages } = loadSite(DIST));
  AFFILIATE_HOSTS = loadAffiliateHosts(args.hosts);
} catch (e) { console.error(`CHECK FAILED\n - ${e.message}`); process.exit(1); }

const isProd = process.env.PUBLIC_ENV === 'production';
const BANNED = /\b(we tested|we've tested|hands-on|in our testing|i used|i tested|we used)\b/i;

let schemaPages = 0;
for (const [path, html] of pages) {
  const is404 = path === '/404.html';
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '';

  if (!title) fail(path, 'missing <title>');
  if (title.length > 60) fail(path, `title ${title.length} chars (>60)`);
  if (!desc) fail(path, 'missing meta description');
  if (desc.length > 155) fail(path, `meta description ${desc.length} chars (>155)`);
  if ((html.match(/<h1[ >]/g) || []).length !== 1) fail(path, 'must have exactly one <h1>');
  if (!is404) {
    if (!path.endsWith('/')) fail(path, 'URL without trailing slash');
    if (!canon) fail(path, 'missing canonical');
    else if (canon !== `https://pickupfinch.com${path}`) fail(path, `canonical mismatch: ${canon}`);
  }
  if (isProd && !is404 && /noindex/.test(robots)) fail(path, 'noindex on a production page');
  if (!isProd && !/noindex/.test(robots)) fail(path, 'preview build must be noindex');

  if (BANNED.test(html) && !/data-track="tested"/.test(html)) fail(path, 'experience phrase on a page not marked data-track="tested"');

  // affiliate links: rel must include sponsored; disclosure must exist before the first one
  const links = [...html.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)];
  const aff = links.filter((m) => {
    try { return hostMatches(new URL(m[1]).hostname, AFFILIATE_HOSTS); } catch { return false; }
  });
  for (const m of aff) if (!/rel="[^"]*sponsored/.test(m[0])) fail(path, `affiliate link without rel="sponsored": ${m[1]}`);
  // disclosure: every card or section holding an affiliate link carries its own data-disclosure above the link
  // (scripts/lib/disclosure.mjs); a link outside any card or section needs one above it on the page.
  if (aff.length) {
    const isAff = (u) => { try { return hostMatches(new URL(u).hostname, AFFILIATE_HOSTS); } catch { return false; } };
    for (const p of disclosureProblems(html, isAff)) fail(path, `${p.reason}: ${p.href}`);
  }

  // consent (roadmap step 4): GA4 may only start after consent, so no Google tag in server HTML; the Termly CMP must be
  // the first external script; once /privacy/ exists every page links to it (footer).
  if (/<script[^>]*\ssrc="https:\/\/www\.googletagmanager\.com\//i.test(html)) fail(path, 'Google tag in server HTML (it may load only after consent)');
  const ext = [...html.matchAll(/<script[^>]*\ssrc="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]);
  if (ext.length && !/^https:\/\/app\.termly\.io\//.test(ext[0])) fail(path, `first external script is not the Termly CMP: ${ext[0]}`);
  if (pages.has('/privacy/') && path !== '/privacy/' && !/<a\s[^>]*href="\/privacy\/"/.test(html)) fail(path, 'no link to /privacy/');

  // structured data (JSON-LD)
  const sc = checkSchema(path, html, pages);
  sc.fails.forEach((m) => fail(path, m));
  sc.warns.forEach((m) => warns.push(`${path}: ${m}`));
  schemaPages += sc.blocks ? 1 : 0;

  // "On this page" list (PR-UX1, Plan LATEST 208): must name exactly the h2 headings that follow it, same ids, same
  // words, same order, so a renamed or added heading cannot leave the list stale.
  const plain = (x) => x.replace(/<[^>]+>/g, '').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  for (const m of html.matchAll(/<nav\b[^>]*\bdata-toc\b[^>]*>([\s\S]*?)<\/nav>/g)) {
    const listed = [...m[1].matchAll(/<a\s[^>]*href="#([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((x) => `${x[1]}|${plain(x[2])}`);
    const after = html.slice(m.index + m[0].length);
    const heads = [...after.matchAll(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/g)].map((x) => `${(x[1].match(/\bid="([^"]+)"/) || [])[1] ?? '(no id)'}|${plain(x[2])}`);
    if (!listed.length) fail(path, 'on-page contents list is empty');
    else if (listed.join('\n') !== heads.join('\n')) {
      const i = listed.findIndex((x, k) => x !== heads[k]);
      fail(path, `on-page contents list does not match the h2 headings after it (first difference: list "${listed[i] ?? '(end)'}", page "${heads[i] ?? '(end)'}")`);
    }
  }

  // Same-page jump links (contents list, chooser, 'see how we chose'; PR-UX3) must land on an id on the page.
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]));
  for (const m of html.matchAll(/<a\s[^>]*href="#([^"]+)"/g)) if (!ids.has(m[1])) fail(path, `jump link #${m[1]} has no matching id on the page`);

  // Link text that spells an address is written one way on every page (213gv polish): no https://, keep www. when the
  // link has it, no trailing slash. Shortened text (a cut query string, a brand name) is fine.
  for (const m of html.matchAll(/<a\s[^>]*href="https?:\/\/([^"\/?#]+)[^"]*"[^>]*>([^<]*)<\/a>/g)) {
    const text = m[2].trim();
    if (!/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(text)) continue;
    const textHost = text.split('/')[0];
    const bare = (h) => h.toLowerCase().replace(/^www\./, '');
    if (!text.includes('/') && bare(textHost) !== bare(m[1])) continue; // a name such as Smith.ai linking elsewhere
    if (textHost.toLowerCase() !== m[1].toLowerCase()) fail(path, `link text host "${textHost}" differs from the link's host "${m[1]}"`);
    if (text.length > textHost.length && text.endsWith('/')) fail(path, `link text ends with a slash: ${text}`);
  }

  // internal links must resolve to a built page
  for (const m of html.matchAll(/<a\s[^>]*href="(\/[^"#?]*)"/g)) {
    const target = m[1];
    if (!pages.has(target) && !files.includes(join(DIST, target))) fail(path, `broken internal link ${target}`);
  }
}

if (!pages.has('/404.html')) fail('site', 'no 404.html');
if (!files.some((f) => /sitemap-index\.xml$/.test(f))) fail('site', 'no sitemap-index.xml');
const robotsTxt = existsSync(join(DIST, 'robots.txt')) ? readFileSync(join(DIST, 'robots.txt'), 'utf8') : '';
if (!/Sitemap:/i.test(robotsTxt)) fail('site', 'robots.txt missing Sitemap line');
if (/Disallow:\s*\/\s*$/m.test(robotsTxt)) fail('site', 'robots.txt blocks the whole site');

if (warns.length) console.log(`WARNINGS (${warns.length})\n` + warns.map((x) => ' - ' + x).join('\n'));
console.log(`schema: ${schemaPages} of ${pages.size} pages carry JSON-LD`);
if (fails.length) { console.error(`CHECK FAILED (${fails.length})\n` + fails.map((x) => ' - ' + x).join('\n')); process.exit(1); }
if (!AFFILIATE_HOSTS.length) console.log('NOTE: affiliate host list is empty (no programs yet): rel=sponsored and disclosure rules have nothing to check.');
console.log(`CHECK PASSED: ${pages.size} pages`);
