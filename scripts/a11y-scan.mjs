// Accessibility scan (Oded's A1, 2026-12-21, Plan 213ip-99, work order S2/S4). Target: WCAG 2.2 AA.
// Opens every built page in Chromium at phone and desktop size and checks:
//   1 axe-core (open source) with the tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa (includes target size 2.5.8)
//   2 focus not obscured (2.4.11): tabs through the page; a focused element whose four corners and centre are all
//     covered by another element (a sticky header or a banner) is a finding
// With TERMLY=1 the live Termly script is allowed (the only outside host) and each page is also scanned with the consent
// box open and after it is declined. Without it every outside request is blocked and only the no-banner state runs.
// It never edits anything. Exit 0 always unless A11Y_BLOCK=1 (then exit 1 on any serious or critical axe finding or any
// obscured focus). In the pull request workflow it is BLOCKING (Oded A, 2026-12-21, Plan 213ip-116): own-code serious or critical findings fail the job. One known Termly element on /privacy/ is set aside.
//
//   A11Y_BASE=https://pickupfinch.com TERMLY=1 node scripts/a11y-scan.mjs   (the live site; weekly workflow)
//   node scripts/a11y-scan.mjs                    (needs dist/, playwright and axe-core installed: npm i --no-save playwright axe-core)
//   BROWSER_PATH=/usr/bin/google-chrome node scripts/a11y-scan.mjs
//   Output: a11y-report.json and a11y-report.md (A11Y_OUT overrides the folder), counts on stdout.
import { readdirSync, statSync, writeFileSync, mkdirSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from './lib/static-server.mjs';

const require = createRequire(import.meta.url);
const pw = await import('playwright');
const DIST = process.env.DIST ?? 'dist';
const OUT = process.env.A11Y_OUT ?? '.';
const TERMLY = process.env.TERMLY === '1';
const LIVE = process.env.A11Y_BASE || ''; // for example https://pickupfinch.com : scan the live site (page list still comes from dist/)
const ONLY = process.env.A11Y_PAGES ? process.env.A11Y_PAGES.split(',') : null;
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SIZES = [{ name: 'phone', width: 375, height: 812 }, { name: 'desktop', width: 1280, height: 800 }];
const MAX_TABS = 600; // the longest page has about 380 tab stops (2026-12-21); a run that reaches the cap is an error, never a clean result
mkdirSync(OUT, { recursive: true });

const pages = [];
(function walk(dir, url) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, `${url}${f}/`);
    else if (f === 'index.html') pages.push(url);
  }
})(DIST, '/');
pages.sort();
const todo = ONLY ? pages.filter((p) => ONLY.includes(p)) : pages;
if (!todo.length) { console.error('no pages found (run npm run build first)'); process.exit(2); }

const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const local = LIVE ? null : await startServer(DIST);
const server = local?.server;
const BASE = LIVE ? LIVE.replace(/\/$/, '') : local.url;
const browser = await pw.chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH, args: ['--no-sandbox'] } : {});

async function openPage(path, size) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith('data:')) return route.continue();
    if (LIVE && new URL(u).host === new URL(BASE).host) return route.continue();
    if (TERMLY && /(^|\.)termly\.io\//.test(new URL(u).host + '/')) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  const res = await page.goto(BASE + path, { waitUntil: 'load' });
  const status = res ? res.status() : 0;
  await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' }); // no smooth scroll: focus checks read the final position
  return { ctx, page, status };
}

async function axeRun(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] });
    // One known third-party element is set aside (Oded A, 2026-12-21, Plan 213ip-116): the empty data-request link that Termly writes
    // into /privacy/ (legal text, Oded's, fixed in the Termly dashboard). Everything else counts.
    const known = (n) => location.pathname === '/privacy/' && n.target.join(' ') === '#request > div > a';
    // A finding inside Termly's own consent box is third-party code: reported, never blocking (a Termly release must not block our pull requests).
    const inBox = (n) => { try { const el = document.querySelector(n.target[n.target.length - 1]); return !!(el && el.closest('[data-termly-part], [id^="termly"]')); } catch { return false; } };
    return r.violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !known(n)) })).filter((v) => v.nodes.length).map((v) => ({ id: v.id, impact: v.impact, thirdParty: v.nodes.filter(inBox).length, help: v.help, helpUrl: v.helpUrl, tags: v.tags.filter((t) => t.startsWith('wcag')), count: v.nodes.length, samples: v.nodes.slice(0, 4).map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 140), why: (n.any[0] || n.all[0] || n.none[0] || {}).message || '' })) }));
  }, TAGS);
}

// Tab through the page; report focused elements that are entirely covered by something else.
async function focusObscured(page) {
  const found = [];
  const tiny = [];
  let stops = 0;
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
  const seen = new Set();
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(60);
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return { end: true };
      const b = el.getBoundingClientRect();
      const pts = [[b.left + 1, b.top + 1], [b.right - 1, b.top + 1], [b.left + 1, b.bottom - 1], [b.right - 1, b.bottom - 1], [b.left + b.width / 2, b.top + b.height / 2]];
      const vis = (x, y) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
      let onScreen = pts.filter(([x, y]) => vis(x, y));
      // a box taller or wider than the screen has no corner on screen: test the centre of the part that is
      const ix0 = Math.max(b.left, 0), iy0 = Math.max(b.top, 0), ix1 = Math.min(b.right, innerWidth), iy1 = Math.min(b.bottom, innerHeight);
      if (!onScreen.length && ix1 - ix0 > 2 && iy1 - iy0 > 2) { const mx = (ix0 + ix1) / 2; onScreen = [[mx, iy0 + 2], [mx, (iy0 + iy1) / 2], [mx, iy1 - 2]]; } // 2.4.11 fails only if the box is ENTIRELY hidden: any visible part counts
      let covered = onScreen.length > 0;
      for (const [x, y] of onScreen) {
        const top = document.elementFromPoint(x, y);
        if (top && (top === el || el.contains(top) || top.contains(el))) { covered = false; break; }
      }
      const sel = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '');
      const hidden = b.width <= 2 || b.height <= 2; // visually hidden control (for example a radio drawn by its label): listed on its own
      return { tiny: hidden, sel, text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40), covered: covered && !hidden, offscreen: onScreen.length === 0 && !hidden, key: `${sel}|${Math.round(b.x)}|${Math.round(b.y + scrollY)}` };
    });
    if (r.end) break;
    if (seen.has(r.key)) break; // focus wrapped around
    seen.add(r.key);
    stops++;
    if (r.tiny) tiny.push(`${r.sel}`);
    else if (r.covered) found.push(`${r.sel} "${r.text}"`);
    else if (r.offscreen) found.push(`${r.sel} "${r.text}" (focused but not on screen)`);
  }
  return { stops, found, tiny, capped: stops >= MAX_TABS };
}

const results = [];
const jobs = [];
for (const path of todo) for (const size of SIZES) for (const state of (TERMLY ? ['banner-open', 'banner-declined'] : ['no-banner'])) jobs.push({ path, size, state });
async function runJob({ path, size, state }) {
  const { ctx, page, status } = await openPage(path, size);
  const rec = { url: path, size: size.name, state, violations: [], obscured: [], tiny: [], tabStops: 0, banner: null, error: null };
  try {
    if (status !== 200) rec.error = `page answered HTTP ${status}`;
    if (TERMLY) {
      await page.waitForSelector('[data-tid="banner-decline"]', { timeout: 8000 }).catch(() => {});
      const btn = await page.$('[data-tid="banner-decline"]');
      rec.banner = !!btn && (await btn.isVisible());
      if (!rec.banner) rec.error = 'consent box not seen (Termly down or blocked): this run proves nothing about the box';
      if (state === 'banner-declined') {
        if (btn && rec.banner) { await btn.click(); await page.waitForTimeout(500); }
      }
    }
    rec.violations = await axeRun(page);
    const f = await focusObscured(page);
    rec.tabStops = f.stops;
    rec.obscured = f.found;
    rec.tiny = f.tiny;
    if (f.capped) rec.error = `tab limit of ${MAX_TABS} reached: the rest of the page was not checked`;
  } catch (e) { rec.error = String(e).slice(0, 200); }
  results.push(rec);
  await ctx.close();
}
// four runs at a time (each run has its own browser context)
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) await runJob(jobs[next++]); }));
results.sort((x, y) => (x.url + x.size + x.state).localeCompare(y.url + y.size + y.state));
await browser.close();
server?.close();

// ---- report
const rank = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
const byRule = new Map();
const byPage = new Map();
// obscuredUnderBox: ONLY the known pattern (Oded A, 2026-12-21): on a phone, while the consent box is open, a tall table box (div.cmp-wrap) whose visible part sits under the box. Reported, not blocking. Every other obscured focus blocks, box open or not.
const knownUnderBox = (r, f) => r.state === 'banner-open' && r.size === 'phone' && f.startsWith('div.cmp-wrap');
let obscuredTotal = 0, obscuredUnderBox = 0, thirdParty = 0;
for (const r of results) {
  for (const v of r.violations) {
    byImpact[v.impact] = (byImpact[v.impact] || 0) + v.count;
    if (v.impact === 'critical' || v.impact === 'serious') thirdParty += v.thirdParty || 0;
    const k = `${v.id}|${v.impact}`;
    const e = byRule.get(k) || { id: v.id, impact: v.impact, help: v.help, tags: v.tags, nodes: 0, pages: new Set(), sample: v.samples[0] };
    e.nodes += v.count; e.pages.add(r.url);
    byRule.set(k, e);
    const p = byPage.get(r.url) || { critical: 0, serious: 0, moderate: 0, minor: 0, obscured: 0 };
    p[v.impact] += v.count; byPage.set(r.url, p);
  }
  if (r.obscured.length) { obscuredTotal += r.obscured.length; obscuredUnderBox += r.obscured.filter((f) => knownUnderBox(r, f)).length; const p = byPage.get(r.url) || { critical: 0, serious: 0, moderate: 0, minor: 0, obscured: 0 }; p.obscured += r.obscured.length; byPage.set(r.url, p); }
}
const date = new Date().toISOString().slice(0, 10);
const md = [`# Accessibility scan ${date}`, '', `Target WCAG 2.2 AA. axe-core ${(JSON.parse(readFileSync(require.resolve('axe-core/package.json'), 'utf8'))).version}, tags ${TAGS.join(', ')}. ${todo.length} pages x ${SIZES.length} sizes x ${TERMLY ? 'banner open and declined' : 'no banner (Termly blocked)'} = ${results.length} runs. Focus-obscured check (2.4.11) tabs up to ${MAX_TABS} stops per run.`, '',
  `Axe findings (element count): critical ${byImpact.critical}, serious ${byImpact.serious}, moderate ${byImpact.moderate}, minor ${byImpact.minor}. Focus obscured: ${obscuredTotal}. Runs with an error: ${results.filter((r) => r.error).length}.${TERMLY ? ` Consent box seen in ${results.filter((r) => r.banner).length} of ${results.length} runs.` : ''}`, '',
  '## By rule', '', '| Rule | Impact | WCAG | Elements | Pages | Example |', '| --- | --- | --- | --- | --- | --- |',
  ...[...byRule.values()].sort((a, b) => rank[a.impact] - rank[b.impact] || b.nodes - a.nodes).map((e) => `| ${e.id} | ${e.impact} | ${e.tags.join(' ')} | ${e.nodes} | ${e.pages.size} | \`${(e.sample?.target || '').slice(0, 60)}\` ${e.sample?.why ? '- ' + e.sample.why.slice(0, 90) : ''} |`),
  '', '## By page (all sizes and states added together)', '', '| Page | critical | serious | moderate | minor | focus obscured |', '| --- | --- | --- | --- | --- | --- |',
  ...todo.map((u) => { const p = byPage.get(u) || { critical: 0, serious: 0, moderate: 0, minor: 0, obscured: 0 }; return `| ${u} | ${p.critical} | ${p.serious} | ${p.moderate} | ${p.minor} | ${p.obscured} |`; }),
];
const obs = results.filter((r) => r.obscured.length);
if (obs.length) { md.push('', '## Focus obscured (2.4.11)', ''); for (const r of obs) md.push(`- ${r.url} ${r.size} ${r.state}: ${[...new Set(r.obscured)].slice(0, 5).join('; ')}`); }
const tinyAll = [...new Set(results.flatMap((r) => r.tiny))];
if (tinyAll.length) md.push('', '## Visually hidden controls that take keyboard focus (check by eye that the label shows a focus ring)', '', ...tinyAll.map((t) => `- ${t}`));
const errs = results.filter((r) => r.error);
if (errs.length) { md.push('', '## Run errors', ''); for (const r of errs) md.push(`- ${r.url} ${r.size} ${r.state}: ${r.error}`); }
writeFileSync(join(OUT, 'a11y-report.json'), JSON.stringify({ date, results }, null, 1));
writeFileSync(join(OUT, 'a11y-report.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
const runErrors = results.filter((r) => r.error).length; // a run that failed, hit the tab limit, got a non-200 page or never saw the consent box counts as a finding
const blocking = byImpact.critical + byImpact.serious - thirdParty + (obscuredTotal - obscuredUnderBox) + runErrors;
console.log(`tall table box under the open consent box on a phone (reported, not blocking): ${obscuredUnderBox}`);
console.log(`critical or serious findings inside Termly's consent box (reported, not blocking): ${thirdParty}`);
console.log(`runs with an error (blocking): ${runErrors}`);
console.log(`blocking-class findings: ${blocking}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `blocking=${blocking}\n`);
if (process.env.A11Y_BLOCK === '1' && blocking > 0) process.exit(1);
