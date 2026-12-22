// Pre-publish gate. Reads ./dist and fails on rule breaks. Never edits anything.
// Rules from Project Plan: Ahrefs 8 static-site problems, title/meta limits, disclosure, rel=sponsored,
// no experience claims on research pages, tables in HTML, real 404 page; funding note, image alt, heading levels,
// orphan pages (team-design S5, Plan 213hj-2 STEP 5a).
// Usage: node scripts/check-dist.mjs [--dist dist] [--hosts data/affiliate-hosts.json]
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, loadSite, loadAffiliateHosts, affUrlMatches } from './lib/site.mjs';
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
const BANNED = /\b(we tested|we've tested|hands-on|in our testing|our experience with|i used|i tested|we used)\b/i;
// Markup with comments, scripts and styles blanked out, for rules that read only what renders.
const visible = (h) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
const inbound = new Map(); // page path -> count of other pages linking to it (orphan rule)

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
  // Link-preview tags (C1, Plan 213ip-30; Ahrefs 'Open Graph tags missing' / 'X (Twitter) card missing'): every page but
  // the 404 carries og:title, og:description, og:url (= its canonical), og:type, og:image and twitter:card.
  if (!is404) {
    const og = (k) => (html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1];
    for (const k of ['title', 'description', 'url', 'type', 'image']) if (!og(k)) fail(path, `missing og:${k}`);
    if (og('url') && canon && og('url') !== canon) fail(path, `og:url ${og('url')} differs from the canonical`);
    if (!/<meta name="twitter:card" content="[^"]+"/.test(html)) fail(path, 'missing twitter:card');
    // og:type matches the page (polish, Plan 213ip-32): author byline = article; author page = profile; else website.
    const isArticle = /class="byline"[^>]*>[^<]*By <a href="\/author\//.test(html);
    const wantType = isArticle ? 'article' : path.startsWith('/author/') ? 'profile' : 'website';
    if (og('type') && og('type') !== wantType) fail(path, `og:type "${og('type')}" should be "${wantType}"`);
    // og:image is a site file of at least 200x200 px when it is a PNG (X summary card minimum 144x144; Facebook prefers 200x200).
    const img = og('image');
    if (img && img.startsWith('https://pickupfinch.com/')) {
      const f = join(DIST, new URL(img).pathname);
      if (!existsSync(f)) fail(path, `og:image file not in the build: ${img}`);
      else if (/\.png$/i.test(f)) {
        const b = readFileSync(f);
        const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
        if (w < 200 || h < 200) fail(path, `og:image ${w}x${h} px (needs at least 200x200)`);
      }
    }
  } else if (/<meta property="og:/.test(html)) fail(path, '404 page carries Open Graph tags');
  // A page with an author byline ('By <a href="/author/...">') is an article: it carries Article JSON-LD
  // (C1, Plan 213ip-30; Ahrefs 'Article schema missing').
  if (/class="byline"[^>]*>[^<]*By <a href="\/author\//.test(html) && !/"@type":"Article"/.test(html.replace(/\s/g, ''))) fail(path, 'author byline but no Article JSON-LD');
  if (!isProd && !/noindex/.test(robots)) fail(path, 'preview build must be noindex');

  if (BANNED.test(html) && !/data-track="tested"/.test(html)) fail(path, 'experience phrase on a page not marked data-track="tested"');

  // affiliate links: rel must include sponsored; disclosure must exist before the first one
  const links = [...html.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)];
  const isAff = (u) => affUrlMatches(u.replace(/&amp;/g, '&'), AFFILIATE_HOSTS);
  const aff = links.filter((m) => isAff(m[1]));
  for (const m of aff) if (!/rel="[^"]*sponsored/.test(m[0])) fail(path, `affiliate link without rel="sponsored": ${m[1]}`);
  // disclosure: every card or section holding an affiliate link carries its own data-disclosure above the link
  // (scripts/lib/disclosure.mjs); a link outside any card or section needs one above it on the page.
  if (aff.length) {
    for (const p of disclosureProblems(html, isAff)) fail(path, `${p.reason}: ${p.href}`);
  }

  // Page rules added for team-design S5 (Plan 213hj-2 STEP 5a): funding note, image alt, heading levels.
  const vis = visible(html);
  // Funding note (skill Rule 7): every comparison page (<article data-page-type>) carries exactly one
  // class="funding" line above its first h2 and above its first affiliate link. With affiliate links on the page
  // that line is the disclosure (data-disclosure); with none it must not claim one (so a stale disclosure fails).
  if (/<article\b[^>]*\sdata-page-type=/.test(vis)) {
    const fund = [...vis.matchAll(/<[a-z][a-z0-9]*\b[^>]*\sclass="(?:[^"]*\s)?funding(?:\s[^"]*)?"[^>]*>/gi)];
    if (fund.length !== 1) fail(path, `comparison page must have exactly one class="funding" line (found ${fund.length})`);
    else {
      const at = fund[0].index;
      const h2 = vis.search(/<h2[\s>]/);
      if (h2 !== -1 && h2 < at) fail(path, 'funding line comes after the first <h2> (it must sit above the recommendations)');
      const firstAff = [...vis.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"/g)].find((m) => isAff(m[1]));
      if (firstAff && firstAff.index < at) fail(path, 'funding line comes after the first affiliate link');
      const disc = /\sdata-disclosure(\s|=|>|$)/.test(fund[0][0]);
      // rendered markup only: an affiliate link inside a comment or script does not make the page an affiliate page
      const visAff = [...vis.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"/g)].filter((m) => isAff(m[1])).length;
      if (visAff && !disc) fail(path, 'page has affiliate links but its funding line is not the disclosure (no data-disclosure)');
      if (!visAff && disc) fail(path, 'funding line carries data-disclosure but the page has no affiliate links');
    }
  }
  // Image alt: every <img> has an alt attribute (alt="" is allowed for decorative images).
  for (const m of vis.matchAll(/<img\b[^>]*>/gi)) if (!/\salt(=|\s|\/?>)/i.test(m[0].replace(/"[^"]*"|'[^']*'/g, '""'))) fail(path, `image without alt attribute: ${(m[0].match(/\ssrc="([^"]*)"/) || [])[1] ?? m[0].slice(0, 60)}`);
  // Heading levels: the first heading is the h1 and no level is skipped going down (h2 -> h4 fails; up is fine).
  const levels = [...vis.matchAll(/<h([1-6])[\s>]/gi)].map((x) => Number(x[1]));
  if (levels.length && levels[0] !== 1) fail(path, `first heading is <h${levels[0]}>, not the <h1>`);
  for (let i = 1; i < levels.length; i++) if (levels[i] > levels[i - 1] + 1) { fail(path, `heading level skipped: <h${levels[i - 1]}> then <h${levels[i]}>`); break; }

  // consent (roadmap step 4): GA4 may only start after consent, so no Google tag in server HTML; no
  // script from any other host either (the consent box is our own file, src/consent/box.mjs); once /privacy/ exists every page links to it (footer).
  if (/<script[^>]*\ssrc="https:\/\/www\.googletagmanager\.com\//i.test(html)) fail(path, 'Google tag in server HTML (it may load only after consent)');
  const ext = [...html.matchAll(/<script[^>]*\ssrc="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]);
  for (const u of ext) if (!/^https:\/\/www\.googletagmanager\.com\//i.test(u)) fail(path, `script from another host in server HTML: ${u}`);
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
  // Link text with nested tags (e.g. <a><code>site.com/</code></a>) is read as its plain text (213gv-3 checker note).
  for (const m of html.matchAll(/<a\s[^>]*href="https?:\/\/([^"\/?#]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g)) {
    const text = m[2].replace(/<[^>]+>/g, '').trim();
    if (!/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(text)) continue;
    const textHost = text.split('/')[0];
    const bare = (h) => h.toLowerCase().replace(/^www\./, '');
    if (!text.includes('/') && bare(textHost) !== bare(m[1])) continue; // a name such as Smith.ai linking elsewhere
    if (textHost.toLowerCase() !== m[1].toLowerCase()) fail(path, `link text host "${textHost}" differs from the link's host "${m[1]}"`);
    if (text.length > textHost.length && text.endsWith('/')) fail(path, `link text ends with a slash: ${text}`);
  }

  // Internal links that would redirect (C1, Plan 213ip-30; Ahrefs '3XX redirect'): http://, www., or a page path
  // without its trailing slash. Write the final address: https://pickupfinch.com/<path>/ or a /<path>/ link.
  for (const m of html.matchAll(/<a\s[^>]*href="((?:https?:)?\/\/(?:www\.)?pickupfinch\.com[^"]*)"/g)) {
    const u = m[1].replace(/&amp;/g, '&');
    let url; try { url = new URL(u, 'https://pickupfinch.com'); } catch { continue; }
    const pth = url.pathname;
    const fileLike = /\.[a-z0-9]{2,5}$/i.test(pth);
    if (!u.startsWith('https://pickupfinch.com')) fail(path, `internal link points at a redirect (http or www): ${u}`);
    else if (!fileLike && !pth.endsWith('/')) fail(path, `internal link without trailing slash (redirects): ${u}`);
  }
  // internal links must resolve to a built page
  for (const m of html.matchAll(/<a\s[^>]*href="(\/[^"#?]*)"/g)) {
    const target = m[1];
    if (!pages.has(target) && !files.includes(join(DIST, target))) fail(path, `broken internal link ${target}`);
  }
  // orphan rule: count links from other pages (rendered markup only)
  // A #fragment or ?query is dropped, and absolute https://pickupfinch.com/ links count too (PR #66 check MINOR).
  for (const m of vis.matchAll(/<a\s[^>]*href="(?:https:\/\/(?:www\.)?pickupfinch\.com)?(\/[^"#?]*)[^"]*"/g)) if (m[1] !== path) inbound.set(m[1], (inbound.get(m[1]) || 0) + 1);
}

// Orphan pages: every built page except the home page and /404.html is linked from at least one other page.
for (const path of pages.keys()) if (path !== '/' && path !== '/404.html' && !inbound.get(path)) fail(path, 'orphan page: no other page links to it');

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
