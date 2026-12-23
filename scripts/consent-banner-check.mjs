// Consent box check (size: Oded A2, 2026-12-08, Plan LATEST 213gm; own box: Oded's B, 2026-12-22, Plan 213ip-128).
// Opens the built home page in a real browser. No outside host is contacted: every such request is blocked and recorded.
// Size and look:
//   1 the box appears; on 375x812 and 402x874 phones and on desktop it covers at most 30% of the screen (skill page-ux);
//     on 320x568 the share is only reported (D115)
//   2 Accept and Reject have the same size, look and row; all three buttons are fully on screen; at 200% text, also on
//     short screens, the box stays on the screen and every part of it can be reached
// Behaviour (needs a production build: PUBLIC_ENV=production npm run build; on a preview build these are skipped):
//   3 nothing is requested from Google before a choice, after Reject, after closing the settings unsaved, or when the
//     box file does not load; Accept loads the Google tag once, with the ad signals denied
//   4 a later page view keeps the choice without showing the box again
//   5 withdrawing in "Cookie settings" switches GA4 off and deletes its cookies
//   6 Global Privacy Control: no box, no Google tag, also after an earlier Accept
//
//   node scripts/consent-banner-check.mjs              (needs dist/ and Playwright's Chromium)
//   BROWSER_PATH=/usr/bin/google-chrome node scripts/consent-banner-check.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './lib/static-server.mjs';
import { BOX, REJECT, ACCEPT, SETTINGS, showBox } from './lib/consent-box.mjs';

const pw = await import('playwright');
const DIST = process.env.DIST ?? 'dist';
const OUT = process.env.SHOTS ?? 'consent-shots';
mkdirSync(OUT, { recursive: true });
const MAX_SHARE = 0.3;
const SIZES = [
  { name: 'phone-375', width: 375, height: 812, limit: true },
  { name: 'phone-402', width: 402, height: 874, limit: true },
  { name: 'phone-320', width: 320, height: 568, limit: false },
  { name: 'desktop', width: 1440, height: 900, limit: true },
];
const PROD = /const isProd = true;/.test(readFileSync(join(DIST, 'index.html'), 'utf8'));
if (process.env.REQUIRE_PROD === '1' && !PROD) { console.error('REQUIRE_PROD=1 but dist/ is a preview build'); process.exit(2); }

const { server, url: BASE } = await startServer(DIST);
const browser = await pw.chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH, args: ['--no-sandbox'] } : {});
const fails = [];
const lines = [];
let checks = 0;
const check = (ok, where, what) => { checks++; if (!ok) fails.push(`${where}: ${what}`); };

async function visitor({ width = 375, height = 812, gpc = false, dropBox = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await showBox(ctx);
  if (gpc) await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true }); });
  const outside = [];
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (dropBox && u.includes('/_astro/')) return route.abort();
    if (u.startsWith(BASE) || u.startsWith('data:')) return route.continue();
    outside.push(u);
    return route.abort();
  });
  const page = await ctx.newPage();
  const go = async (path = '/') => { await page.goto(BASE + path, { waitUntil: 'load' }); await page.waitForTimeout(400); };
  const tags = () => outside.filter((u) => /googletagmanager\.com\/gtag\/js/.test(u)).length;
  const gaCookies = async () => (await ctx.cookies()).filter((c) => c.name.startsWith('_ga')).length;
  return { ctx, page, go, outside, tags, gaCookies, seen: () => page.locator(BOX).isVisible() };
}

for (const size of SIZES) {
  const where = `home @ ${size.name}`;
  const v = await visitor(size);
  await v.go();
  if (!(await v.seen())) { check(false, where, 'consent box not shown'); await v.ctx.close(); continue; }
  const m = await v.page.evaluate(([box, a, r, s]) => {
    const rect = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); const c = getComputedStyle(e); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom, look: [c.backgroundColor, c.color, c.borderColor, c.fontSize, c.fontWeight].join('|'), cut: e.scrollWidth > e.clientWidth + 1 }; };
    return { vw: innerWidth, vh: innerHeight, box: rect(box), accept: rect(a), reject: rect(r), settings: rect(s) };
  }, [BOX, ACCEPT, REJECT, SETTINGS]);
  const share = (m.box.w * m.box.h) / (m.vw * m.vh);
  lines.push(`${where}: box ${Math.round(m.box.w)}x${Math.round(m.box.h)} = ${(share * 100).toFixed(1)}% of the screen${size.limit ? '' : ' [reported only]'}`);
  if (size.limit) check(share <= MAX_SHARE, where, `consent box covers ${(share * 100).toFixed(1)}% of the screen (limit ${MAX_SHARE * 100}%)`);
  check(m.accept && m.reject && m.settings, where, 'Accept, Reject or Cookie settings button missing');
  if (m.accept && m.reject && m.settings) {
    check(Math.abs(m.accept.w - m.reject.w) <= 1 && Math.abs(m.accept.h - m.reject.h) <= 1, where, 'Accept and Reject differ in size');
    check(m.accept.look === m.reject.look, where, 'Accept and Reject differ in look');
    check(Math.abs(m.accept.y - m.reject.y) <= 1, where, 'Accept and Reject are not on one row');
    for (const [n, q] of Object.entries({ accept: m.accept, reject: m.reject, settings: m.settings })) check(q.x >= 0 && q.r <= m.vw && q.y >= 0 && q.b <= m.vh && !q.cut, where, `${n} button not fully on screen or its text is cut`);
  }
  check(v.outside.length === 0, where, `outside request before any choice: ${v.outside[0]}`);
  await v.page.screenshot({ path: `${OUT}/home-${size.name}.png` });
  await v.page.locator(SETTINGS).click();
  await v.page.waitForTimeout(400);
  check(await v.page.locator('#cc-main .pm').isVisible(), where, 'Cookie settings did not open');
  const ticked = await v.page.evaluate(() => [...document.querySelectorAll('#cc-main .section__toggle')].map((t) => [t.value, t.checked]));
  check(ticked.some(([n, on]) => n === 'analytics' && !on), where, `analytics is not off by default: ${JSON.stringify(ticked)}`);
  await v.page.screenshot({ path: `${OUT}/settings-${size.name}.png` });
  await v.ctx.close();
}

// 200% text (768 px and short screens: fact-check findings, 2026-12-23): the box stays on the screen, its title shows
// first, all of it can be scrolled to, and the buttons may wrap but never overlap or leave the box sideways.
for (const [width, height] of [[320, 568], [375, 812], [667, 375], [812, 375], [844, 390], [768, 1024], [1024, 600], [1280, 600], [1440, 900]]) {
  const where = `200% text @ ${width}x${height}`;
  const v = await visitor({ width, height });
  await v.go();
  await v.page.addStyleTag({ content: 'html{font-size:200%!important}' });
  await v.page.waitForTimeout(300);
  const bad = await v.page.evaluate(([box, ...qs]) => {
    const el = document.querySelector(box); const b = el.getBoundingClientRect(); const out = [];
    const rects = () => qs.map((q) => document.querySelector(q).getBoundingClientRect());
    if (b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) out.push('the box leaves the screen');
    const t = el.querySelector('.cm__title').getBoundingClientRect();
    if (t.top < b.top || t.top >= b.bottom) out.push('the title is not visible at first');
    const r = rects();
    r.forEach((x, i) => { if (x.left < b.left || x.right > b.right) out.push(`button ${i} leaves the box`); r.slice(i + 1).forEach((y) => { if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.push(`button ${i} overlaps another`); }); });
    el.scrollTop = el.scrollHeight;
    rects().forEach((x, i) => { if (x.bottom > b.bottom + 1 || x.bottom > innerHeight) out.push(`button ${i} cannot be scrolled to`); });
    el.scrollTop = 0;
    return out;
  }, [BOX, ACCEPT, REJECT, SETTINGS]);
  check(bad.length === 0, where, bad.join('; '));
  await v.page.screenshot({ path: `${OUT}/bigtext-${width}x${height}.png` });
  await v.ctx.close();
}

if (PROD) {
  { // Accept, return, withdraw
    const v = await visitor();
    await v.go();
    await v.page.locator(ACCEPT).click(); await v.page.waitForTimeout(400);
    check(v.tags() === 1, 'accept', `Google tag loaded ${v.tags()} times, expected 1`);
    const dl = await v.page.evaluate(() => (window.dataLayer || []).map((a) => JSON.parse(JSON.stringify(Array.from(a)))));
    const def = dl.findIndex((a) => a[0] === 'consent' && a[1] === 'default'); const conf = dl.findIndex((a) => a[0] === 'config');
    check(def >= 0 && conf > def && ['ad_storage', 'ad_user_data', 'ad_personalization'].every((k) => dl[def][2][k] === 'denied') && dl[def][2].analytics_storage === 'granted', 'accept', 'ad signals not denied before the Google tag config');
    check(!dl.some((a) => a[0] === 'consent' && Object.entries(a[2]).some(([k, x]) => k.startsWith('ad_') && x !== 'denied')), 'accept', 'an ad signal was granted');
    check(!(await v.seen()), 'accept', 'box still open after a choice');
    await v.go('/about/');
    check(v.tags() === 2 && !(await v.seen()), 'return visit after Accept', 'GA4 not loaded, or the box was shown again');
    // the Google tag is blocked here, so set the cookies it would set
    await v.page.evaluate(() => { document.cookie = '_ga=GA1.1.1.1; path=/; max-age=9999'; document.cookie = '_ga_LPM33092X4=GS1.1.1; path=/; max-age=9999'; });
    await v.page.locator('footer [data-cc="show-preferencesModal"]').click(); await v.page.waitForTimeout(400);
    await v.page.locator('#cc-main .pm [data-role="necessary"]').click(); await v.page.waitForTimeout(400);
    check(await v.page.evaluate(() => window['ga-disable-G-LPM33092X4'] === true), 'withdraw', 'GA4 not switched off');
    check((await v.gaCookies()) === 0, 'withdraw', 'Google Analytics cookies still there');
    await v.go();
    check(v.tags() === 2 && !(await v.seen()), 'return visit after withdrawal', 'GA4 loaded, or the box was shown again');
    await v.ctx.close();
  }
  { // Reject
    const v = await visitor();
    await v.go();
    await v.page.locator(REJECT).click(); await v.page.waitForTimeout(400);
    await v.go('/about/');
    check(v.outside.length === 0 && !(await v.seen()), 'reject', `outside request, or box shown again: ${v.outside[0]}`);
    await v.ctx.close();
  }
  { // Closing the settings without saving is not a choice
    const v = await visitor();
    await v.go();
    await v.page.locator(SETTINGS).click(); await v.page.waitForTimeout(400);
    await v.page.locator('#cc-main .pm__close-btn').click(); await v.page.waitForTimeout(400);
    check(v.outside.length === 0 && (await v.ctx.cookies()).length === 0 && (await v.seen()), 'settings closed unsaved', 'counted as a choice');
    await v.ctx.close();
  }
  { // Global Privacy Control
    const v = await visitor({ gpc: true });
    await v.go();
    check(!(await v.seen()) && v.outside.length === 0, 'Global Privacy Control', 'box shown or outside request');
    await v.page.locator('footer [data-cc="show-preferencesModal"]').click(); await v.page.waitForTimeout(400);
    await v.page.locator('#cc-main .pm [data-role="all"]').click(); await v.page.waitForTimeout(400);
    check(v.tags() === 0, 'Global Privacy Control', 'GA4 loaded after Accept');
    await v.ctx.close();
  }
  { // The box file fails to load
    const v = await visitor({ dropBox: true });
    await v.go();
    check(!(await v.seen()) && v.outside.length === 0, 'box file blocked', 'Google requested without a box');
    await v.ctx.close();
  }
} else lines.push('behaviour checks skipped: dist/ is a preview build');

await browser.close();
server.close();
for (const l of lines) console.log(l);
if (fails.length) {
  console.error(`\nConsent box check: ${fails.length} FAIL of ${checks}`);
  for (const f of fails) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`\nConsent box check: PASS (${checks} checks)`);
