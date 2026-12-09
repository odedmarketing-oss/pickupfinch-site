// Consent box size check (Oded A2, 2026-12-08, Plan LATEST 213gm). Loads the built home page with the LIVE Termly
// script (the only outside host allowed; Google and everything else stay blocked) and checks the consent box that
// Termly draws, without clicking anything:
//   1 the box appears, and the Termly hooks still exist: src/styles/site.css relies on the data-termly-part attributes;
//     this script also reads the data-tid button hooks (site.css does not use those). Termly's layout setting
//     (data-termly-variant / size) is not read directly: a change there shows up as a size or button-row failure
//   2 phone sizes: Accept and Decline have the same size and sit on one row, and all three buttons are fully on screen;
//     on the skill's reference phone (375x812) and the iPhone size of browser-check.mjs (402x874) the box covers at
//     most 30% of the screen (skill page-ux threshold). On the small 320x568 screen the share is only reported
//     (D115, 2026-12-08: 30% is not reachable there at a readable 12 px text size)
//   3 desktop: the box exists and covers at most 30% of the screen
// Runs in GitHub Actions (.github/workflows/lab.yml, job "Consent box size"): on every PR and weekly, because Termly
// can change its markup at any time without a change on our side. Not a required check (Termly or its host can be down).
//
//   node scripts/consent-banner-check.mjs              (needs dist/ and Playwright's Chromium)
//   BROWSER_PATH=/usr/bin/google-chrome node scripts/consent-banner-check.mjs
import { mkdirSync } from 'node:fs';
import { startServer } from './lib/static-server.mjs';

const pw = await import('playwright');
const DIST = process.env.DIST ?? 'dist';
const OUT = process.env.SHOTS ?? 'consent-shots';
mkdirSync(OUT, { recursive: true });
const MAX_SHARE = 0.3;
const SIZES = [
  { name: 'phone-375', width: 375, height: 812, phone: true, limit: true },
  { name: 'phone-402', width: 402, height: 874, phone: true, limit: true },
  { name: 'phone-320', width: 320, height: 568, phone: true, limit: false },
  { name: 'desktop', width: 1440, height: 900, phone: false, limit: true },
];

const { server, url: BASE } = await startServer(DIST);
const browser = await pw.chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH, args: ['--no-sandbox'] } : {});
const fails = [];
const lines = [];
const check = (ok, where, what) => { if (!ok) fails.push(`${where}: ${what}`); };

for (const size of SIZES) {
  const where = `home @ ${size.name}`;
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
  const google = [];
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith('data:') || u.startsWith('https://app.termly.io/')) return route.continue();
    if (/googletagmanager\.com|google-analytics\.com|doubleclick\.net/.test(u)) google.push(u);
    return route.abort();
  });
  const page = await ctx.newPage();
  await page.goto(BASE + '/', { waitUntil: 'load' });
  const box = page.locator("[data-termly-part='consent-banner']");
  try {
    await box.waitFor({ state: 'visible', timeout: 20000 });
  } catch {
    check(false, where, "Termly consent box not shown within 20 s (Termly down, or its data-termly-part='consent-banner' hook is gone)");
    await ctx.close();
    continue;
  }
  await page.waitForTimeout(500);
  const m = await page.evaluate(() => {
    const b = document.querySelector("[data-termly-part='consent-banner']");
    const r = b.getBoundingClientRect();
    const rect = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return { x: q.left, y: q.top, w: q.width, h: q.height, r: q.right, b: q.bottom }; };
    const actions = b.querySelector("[data-termly-part='banner-actions']");
    return {
      vw: innerWidth, vh: innerHeight,
      box: { w: r.width, h: r.height, top: r.top },
      message: Boolean(b.querySelector("[data-termly-part='banner-message']")),
      actionsDir: actions ? getComputedStyle(actions).flexDirection : null,
      accept: rect(b.querySelector("[data-tid='banner-accept']")),
      decline: rect(b.querySelector("[data-tid='banner-decline']")),
      prefs: rect(b.querySelector("[data-focus-id='preferences-button']")),
    };
  });
  const share = (m.box.w * m.box.h) / (m.vw * m.vh);
  lines.push(`${where}: box ${Math.round(m.box.w)}x${Math.round(m.box.h)} = ${(share * 100).toFixed(1)}% of the screen (height ${((m.box.h / m.vh) * 100).toFixed(1)}%)${size.limit ? '' : ' [reported only]'}`);
  check(m.message, where, "Termly hook data-termly-part='banner-message' missing");
  check(m.actionsDir !== null, where, "Termly hook data-termly-part='banner-actions' missing");
  check(m.accept && m.decline && m.prefs, where, 'Accept, Decline or Preferences button hook missing (data-tid / data-focus-id)');
  if (size.limit) check(share <= MAX_SHARE, where, `consent box covers ${(share * 100).toFixed(1)}% of the screen (limit ${MAX_SHARE * 100}%)`);
  check(google.length === 0, where, `Google request before any consent choice: ${google[0]}`);
  if (size.phone && m.accept && m.decline && m.prefs) {
    check(m.actionsDir === 'row-reverse', where, `phone button row style not applied (flex-direction is ${m.actionsDir})`);
    check(Math.abs(m.accept.w - m.decline.w) <= 1 && Math.abs(m.accept.h - m.decline.h) <= 1, where, 'Accept and Decline differ in size');
    check(Math.abs(m.accept.y - m.decline.y) <= 1 && Math.abs(m.accept.y - m.prefs.y) <= 1, where, 'buttons are not on one row');
    for (const [n, q] of Object.entries({ accept: m.accept, decline: m.decline, preferences: m.prefs })) {
      check(q.x >= 0 && q.r <= m.vw && q.y >= 0 && q.b <= m.vh, where, `${n} button not fully on screen`);
    }
  }
  await page.screenshot({ path: `${OUT}/home-${size.name}.png` });
  await ctx.close();
}

await browser.close();
server.close();
for (const l of lines) console.log(l);
if (fails.length) {
  console.error(`\nConsent box check: ${fails.length} FAIL`);
  for (const f of fails) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log('\nConsent box check: PASS');
