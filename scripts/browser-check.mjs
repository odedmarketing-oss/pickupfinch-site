// Browser checks (Plan LATEST 199c, decision A+, roadmap step R2b): opens every built page in one browser engine at
// phone, tablet and desktop sizes and checks the things a layout change can break. Runs in GitHub Actions
// (.github/workflows/browsers.yml) for Chromium, WebKit (Safari's engine) and Firefox. Read-only: it only reads dist/.
//
//   BROWSER=webkit node scripts/browser-check.mjs        (chromium | webkit | firefox; default chromium)
//   BROWSER_PATH=/usr/bin/google-chrome ...              (optional: use an installed browser, for local runs)
//
// Checks per page and size:
//   1 the page loads (HTTP 200) with no script error
//   2 no sideways page scroll, and nothing in the page body reaches past the right edge of the screen (the page clips
//     sideways overflow, so a too-wide block would not scroll: its text would simply be cut off, as on the iPhone
//     screenshots of 2026-12-04; content inside a box that scrolls sideways on purpose does not count)
//   3 a table wider than its box shows the "more to the right" cue
//   4 the page carries no script from another host, and nothing is requested from Google before a choice
//   5 the picker works: another call volume shows its own price and hides the default one; a filter never shows
//     more cards than exist and the "Showing n of m" line matches; the "Other" number prices the first card
//     (the cost page has its own picker for calls and minutes: repricing, cost order, "Show all", type, "Other")
//   6 an unknown URL answers HTTP 404 with the not-found page
// Other websites are never contacted: every request that is not to the local test server is blocked and recorded.
// Screenshots of the first screen (phone and desktop) are saved under browser-shots/<browser>/ for a human to look at.
import { readdirSync, statSync, mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './lib/static-server.mjs';

const NAME = process.env.BROWSER ?? 'chromium';
const pw = await import('playwright');
if (!pw[NAME]) { console.error(`unknown browser ${NAME}`); process.exit(2); }
const DIST = process.env.DIST ?? 'dist';
const OUT = join(process.env.SHOTS ?? 'browser-shots', NAME);
mkdirSync(OUT, { recursive: true });

const SIZES = [
  { name: 'phone', width: 375, height: 812, shot: true, interact: true },
  { name: 'iphone', width: 402, height: 874, shot: true, interact: false, mobile: true },
  { name: 'tablet', width: 768, height: 1024, shot: false, interact: false },
  { name: 'desktop', width: 1440, height: 900, shot: true, interact: true },
];
const pages = [];
(function walk(dir, url) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, `${url}${f}/`);
    else if (f === 'index.html') pages.push(url);
  }
})(DIST, '/');
pages.sort();
if (!pages.length) { console.error(`no pages found in ${DIST}/ (run npm run build first)`); process.exit(2); }

const { server, url: BASE } = await startServer(DIST);
const browser = await pw[NAME].launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH, args: ['--no-sandbox'] } : {});
const fails = [];
let checks = 0;
const check = (ok, where, what) => { checks++; if (!ok) fails.push(`${where}: ${what}`); };
const slug = (u) => (u === '/' ? 'home' : u.replace(/^\/|\/$/g, '').replace(/\//g, '_'));

async function open(path, size) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, ...(size.mobile && NAME !== 'firefox' ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}) });
  const blocked = [];
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith('data:')) return route.continue();
    blocked.push(u);
    return route.abort();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  const res = await page.goto(BASE + path, { waitUntil: 'load' });
  await page.waitForTimeout(150);
  return { ctx, page, res, blocked, errors };
}
const shown = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return Boolean(e) && getComputedStyle(e).display !== 'none'; }, sel);

for (const path of pages) {
  for (const size of SIZES) {
    const where = `${path} @ ${size.name}`;
    const { ctx, page, res, blocked, errors } = await open(path, size);
    try {
      check(res && res.status() === 200, where, `HTTP ${res ? res.status() : 'no response'}`);
      check(errors.length === 0, where, `script error: ${errors[0]}`);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(over <= 1, where, `page is ${over}px wider than the screen`);
      const wide = await page.evaluate(() => {
        const W = document.documentElement.clientWidth; const out = [];
        const hidden = (e) => { const s = getComputedStyle(e); return s.position === 'absolute' && s.clip !== 'auto'; };
        const inScroller = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowX) || hidden(p)) return true; } return false; };
        for (const e of document.querySelectorAll('main *')) {
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.height > 0 && r.right > W + 1 && !hidden(e) && !inScroller(e)) out.push(`${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.id ? '#' + e.id : ''} (right edge ${Math.round(r.right)} of ${W}, width ${Math.round(r.width)})`);
        }
        return out;
      });
      check(wide.length === 0, where, `${wide.length} element(s) reach past the right edge: ${wide.slice(0, 4).join('; ')}`);
      const cut = await page.evaluate(() => [...document.querySelectorAll('.scroll > .table-wrap')].filter((w) => w.scrollWidth > w.clientWidth + 2 && !w.parentNode.classList.contains('pf-more')).length);
      check(cut === 0, where, `${cut} cut table(s) without the scroll cue`);
      const ext = await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.src).filter((s) => !s.startsWith(location.origin)));
      check(ext.length === 0, where, `script from another host: ${ext[0]}`);
      const google = blocked.filter((u) => /googletagmanager\.com|google-analytics\.com|doubleclick\.net/.test(u));
      check(google.length === 0, where, `Google request before any consent choice: ${google[0]}`);

      if (size.interact) {
        // picker with cards (hub and comparison pages)
        if (await page.locator('#picker').count() && await page.locator('.cards:not(.cost-cards) > .card').count()) {
          const other = await page.evaluate(() => { const r = [...document.querySelectorAll('#picker input[name="calls"]')].find((x) => !x.checked && x.value !== 'x'); return r ? r.value : null; });
          const start = await page.evaluate(() => document.querySelector('#picker input[name="calls"]:checked').value);
          if (other) {
            await page.locator(`label[for="c${other}"]`).click();
            check(await shown(page, `.cards > .card .price[data-c="${other}"]`) && !(await shown(page, `.cards > .card .price[data-c="${start}"]`)), where, `picking ${other} calls did not switch the card price`);
            await page.locator(`label[for="c${start}"]`).click();
          }
          const total = await page.locator('.cards > .card').count();
          const filter = page.locator('#picker .toggles label').first();
          if (await filter.count()) {
            // on phone widths the filters open from a "Filters" button
            const more = page.locator('#picker label.more-label');
            if (await more.count() && await more.isVisible()) {
              await more.click();
              const hiddenPills = await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('#picker .toggles label')].filter((l) => { const r = l.getBoundingClientRect(); return r.width === 0 || r.right > W + 1; }).length; });
              check(hiddenPills === 0, where, `${hiddenPills} filter(s) hidden or cut off after opening "Filters"`);
            }
            await filter.click();
            const left = await page.evaluate(() => [...document.querySelectorAll('.cards > .card')].filter((c) => getComputedStyle(c).display !== 'none').length);
            const line = (await page.locator('#shown').textContent()) || '';
            check(left <= total && (left === total ? line === '' : line === `Showing ${left} of ${total} services.`), where, `filter count line is "${line}" with ${left} of ${total} cards shown`);
            await filter.click();
          }
          if (await page.locator('label[for="cx"]').count()) {
            await page.locator('label[for="cx"]').click();
            await page.locator('#cnum').fill('60');
            const xv = await page.evaluate(() => { const c = [...document.querySelectorAll('.cards > .card')].find((k) => k.querySelector('.price[data-c="x"] .xv')); const b = c && c.querySelector('.price[data-c="x"]'); return b && getComputedStyle(b).display !== 'none' ? b.querySelector('.xv').textContent : null; });
            check(xv !== null && /^(\$[\d,.]+( to \$[\d,.]+)?|not computable)$/.test(xv), where, `the "Other" call number shows "${xv}" on the first priced card`);
          }
        }
        // cost calculator (CostCards.astro): calls and minutes reprice every card, cards stay in cost order, "Show all" and
        // the type choice show the right number of cards, an impossible number shows a message and keeps the last prices
        if (await page.locator('#cost-cards').count()) {
          const read = () => page.evaluate(() => { const all = [...document.querySelectorAll('#cost-cards > .card')], open = all.filter((c) => getComputedStyle(c).display !== 'none'); const amount = (c) => { const t = c.querySelector('.cost-v').textContent; return /^(Up to )?\$[\d,.]+$/.test(t) ? Number(t.replace(/[^\d.]/g, '')) : t === 'Cannot be priced' ? Infinity : NaN; }; return { total: all.length, live: all.filter((c) => c.dataset.type === 'live').length, open: open.length, kinds: [...new Set(open.map((c) => c.dataset.type))].sort().join(), costs: all.map(amount), key: all.map((c) => `${c.dataset.key} ${c.querySelector('.cost-v').textContent}`).sort().join('|'), line: document.getElementById('shown').textContent, msg: document.getElementById('cost-msg').textContent }; });
          const sorted = (r) => r.costs.every((x, i) => !Number.isNaN(x) && (i === 0 || x >= r.costs[i - 1]));
          const a = await read();
          check(a.open >= 6 && a.open < a.total && a.kinds === 'ai,live' && sorted(a), where, `cost cards at the start: ${a.open} of ${a.total} shown, kinds ${a.kinds}, in cost order ${sorted(a)}`);
          await page.locator('label[for="calls-200"]').click();
          const b = await read();
          check(b.key !== a.key && sorted(b) && b.line.includes('200 calls'), where, `picking 200 calls did not reprice the cost cards (line "${b.line}")`);
          await page.locator('label[for="mins-5"]').click();
          const c = await read();
          check(c.key !== b.key && sorted(c) && c.line.includes('5 minutes'), where, `picking 5 minutes did not reprice the cost cards (line "${c.line}")`);
          await page.locator('#cost-more').click();
          const d = await read();
          check(d.open === d.total, where, `"Show all" shows ${d.open} of ${d.total} cost cards`);
          await page.locator('label[for="who-live"]').click();
          const e = await read();
          check(e.open === e.live && e.kinds === 'live', where, `"A person" shows ${e.open} cards of ${e.live}, kinds ${e.kinds}`);
          await page.locator('label[for="calls-x"]').click();
          await page.locator('#calls-n').fill('60');
          const f = await read();
          check(f.key !== e.key && sorted(f) && f.line.includes('60 calls') && f.msg === '', where, `"Other" 60 calls did not reprice the cost cards (line "${f.line}")`);
          await page.locator('#calls-n').fill('0');
          const g = await read();
          check(g.msg !== '' && g.key === f.key, where, 'an impossible call number shows no message or changes the prices');
        }
        // home page answer box
        if (await page.locator('.answer .picker').count()) {
          const other = await page.evaluate(() => { const r = [...document.querySelectorAll('.answer input[name="calls"]')].find((x) => !x.checked && x.value !== 'x'); return r ? r.value : null; });
          if (other) {
            await page.locator(`.answer label[for="c${other}"]`).click();
            check(await shown(page, `.answer .ranges[data-c="${other}"]`), where, `picking ${other} calls did not switch the cost ranges`);
          }
        }
      }
      if (size.shot) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.reload({ waitUntil: 'load' });
        await page.screenshot({ path: join(OUT, `${slug(path)}-${size.name}.png`) });
      }
    } catch (e) {
      check(false, where, `check crashed: ${String(e.message || e).split('\n')[0]}`);
    }
    await ctx.close();
  }
}
{
  const { ctx, page, res } = await open('/no-such-page-browser-check/', SIZES[0]);
  check(res && res.status() === 404, 'unknown URL', `HTTP ${res ? res.status() : 'no response'} (expected 404)`);
  check((await page.locator('h1').count()) === 1, 'unknown URL', 'the not-found page has no single h1');
  await ctx.close();
}
await browser.close();
server.close();

const version = browser.version ? browser.version() : '';
const head = `Browser check, ${NAME} ${version}: ${pages.length} pages x ${SIZES.length} sizes, ${checks} checks, ${fails.length} failed`;
const body = fails.length ? fails.map((f) => `- FAIL ${f}`).join('\n') : '- all checks passed';
console.log(`${head}\n${body}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${head}\n${body}\n`);
process.exit(fails.length ? 1 : 0);
