// Layout-integrity scan (Oded OK in chat 2026-12-21, Plan 213ip-107, layer 1 of the total page check).
// Opens every built page and the 404 page at seven widths and flags what axe cannot see:
//   overlap       two visible text, link, button, image or heading boxes cover each other (neither inside the other;
//                 fixed and sticky parts are skipped; areas clipped by a scroll box are cut first)
//   h-scroll      the page is wider than the screen, or a visible element sticks out past the right or left edge
//   clipped       a box with overflow hidden or clip has text wider or taller than the box
//   image         an image that finished loading but has no pixels
//   cardrow       a card's button row is not the card's full width, or its buttons differ in size
//   console       a JavaScript error, a failed request on our own host (4xx, 5xx) or a console error
// With CONSENT=1 each page is scanned with the site's own consent box open and after Reject; otherwise the box stays hidden
// (it hides itself from automated browsers) and only the no-banner state runs. Every outside request is blocked.
// MODES=standard,dark,bigtext,landscape,devices (default standard): standard = the widths above; dark = Chromium with automatic page darkening
// (the dark look on Samsung Internet and Chrome; the site has no dark theme of its own) at 375 and 1280; bigtext = text at 200% (what the browser or Android font-size setting does) at 375 and 768; landscape = phones and
// tablets turned sideways; devices = real device profiles (iPhone SE, 13, 15 Pro Max; Pixel 7; Galaxy S9+ and Tab S4; iPad Mini and
// Pro 11) with touch, device pixel ratio and each device's own engine (WebKit for Apple).
// ENGINE=chromium|firefox|webkit (default chromium; the devices mode picks the engine of each profile). SHOTS=1 saves a full-page screenshot per page at 375, 768 and 1280
// (no-banner or declined state) into <out>/shots for the picture review.
// It never edits anything. Warn-only: exit 1 only when LAYOUT_BLOCK=1 and there are findings.
//
//   LAYOUT_BASE=https://pickupfinch.com CONSENT=1 node scripts/layout-scan.mjs   (live site; weekly workflow)
//   node scripts/layout-scan.mjs     (needs dist/ and playwright: npm i --no-save playwright)
//   BROWSER_PATH=/usr/bin/google-chrome node scripts/layout-scan.mjs
//   Output: layout-report.json and layout-report.md (LAYOUT_OUT overrides the folder); blocking=<n> goes to $GITHUB_OUTPUT.
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './lib/static-server.mjs';
import { builtPages, wantStatus } from './lib/scan-pages.mjs';
import { REJECT, showBox } from './lib/consent-box.mjs';

const pw = await import('playwright');
const DIST = process.env.DIST ?? 'dist';
const OUT = process.env.LAYOUT_OUT ?? '.';
const CONSENT = process.env.CONSENT === '1';
const LIVE = process.env.LAYOUT_BASE || '';
const ENGINE = process.env.ENGINE || 'chromium';
const SHOTS = process.env.SHOTS === '1';
const ONLY = process.env.LAYOUT_PAGES ? process.env.LAYOUT_PAGES.split(',') : null;
const WIDTHS = (process.env.LAYOUT_WIDTHS || '320,375,414,768,1024,1280,1920').split(',').map(Number);
const SHOT_WIDTHS = [375, 768, 1280];
const heightFor = (w) => (w < 600 ? 812 : w < 1000 ? 1024 : 800);
mkdirSync(OUT, { recursive: true });
if (SHOTS) mkdirSync(join(OUT, 'shots'), { recursive: true });

const pages = builtPages(DIST, { live: !!LIVE });
const todo = ONLY ? pages.filter((p) => ONLY.includes(p)) : pages;
if (!todo.length) { console.error('no pages found (run npm run build first)'); process.exit(2); }

const local = LIVE ? null : await startServer(DIST);
const server = local?.server;
const BASE = LIVE ? LIVE.replace(/\/$/, '') : local.url;
const launch = process.env.BROWSER_PATH && ENGINE === 'chromium' ? { executablePath: process.env.BROWSER_PATH, args: ['--no-sandbox'] } : {};
const browsers = {};
// 'chromium-forcedark' is Chromium with automatic page darkening: the site has no dark theme of its own, so the dark look people
// see on Samsung Internet, Chrome and Opera is the browser inverting our colours (Oded's phone, 2026-12-21)
// one launch per engine: the map holds the launch promise, so parallel runs share it
const getBrowser = (engine) => (browsers[engine] ??= engine === 'chromium-forcedark' ? pw.chromium.launch({ ...launch, args: [...(launch.args || []), '--enable-features=WebContentsForceDark:inversion_method/cielab_based/image_behavior/selective/foreground_lightness_threshold/150/background_lightness_threshold/205'] }) : pw[engine].launch(engine === 'chromium' ? launch : {}));
const MODES = (process.env.MODES || 'standard').split(',');
const DEVICES = ['iPhone SE', 'iPhone 13', 'iPhone 15 Pro Max', 'Pixel 7', 'Galaxy S9+', 'Galaxy Tab S4', 'iPad Mini', 'iPad Pro 11'];
const specs = []; // one entry per way to open a page: { mode, label, engine, opts, css }
if (MODES.includes('standard')) for (const w of WIDTHS) specs.push({ mode: 'standard', label: String(w), width: w, engine: ENGINE, opts: { viewport: { width: w, height: heightFor(w) } } });
if (MODES.includes('dark')) for (const w of [375, 1280]) specs.push({ mode: 'dark', label: `dark ${w}`, width: w, engine: 'chromium-forcedark', opts: { viewport: { width: w, height: heightFor(w) }, colorScheme: 'dark' } });
if (MODES.includes('bigtext')) for (const w of [375, 768]) specs.push({ mode: 'bigtext', label: `text 200% ${w}`, width: w, engine: ENGINE, opts: { viewport: { width: w, height: heightFor(w) } }, css: 'html{font-size:200%!important}' });
if (MODES.includes('landscape')) for (const [w, h] of [[667, 375], [844, 390], [915, 412], [1024, 768]]) specs.push({ mode: 'landscape', label: `landscape ${w}x${h}`, width: w, engine: ENGINE, opts: { viewport: { width: w, height: h }, isMobile: ENGINE !== 'firefox', hasTouch: true } });
if (MODES.includes('devices')) for (const d of DEVICES) { const dev = pw.devices[d]; if (!dev) { console.error('unknown device ' + d); continue; } const { defaultBrowserType, ...opts } = dev; specs.push({ mode: 'devices', label: d, width: opts.viewport.width, engine: defaultBrowserType, opts }); }

// Runs inside the page. Returns plain findings; no DOM nodes leave the page.
function inPage() {
  const out = { overlap: [], hscroll: [], clipped: [], image: [], cardrow: [] };
  const W = document.documentElement.clientWidth;
  const label = (e) => { const t = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 40); return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : ''}${t ? ' "' + t + '"' : ''}`; };
  const cs = new Map();
  const style = (e) => { let s = cs.get(e); if (!s) { s = getComputedStyle(e); cs.set(e, s); } return s; };
  const skipTree = (e) => { for (let n = e; n && n !== document.documentElement; n = n.parentElement) { const s = style(n); if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0' || s.position === 'fixed' || s.position === 'sticky') return true; } return false; };
  // visible box: own rect cut by every ancestor that clips (overflow not visible)
  const vis = (e) => {
    let r = e.getBoundingClientRect();
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (let n = e.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const s = style(n);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { const c = n.getBoundingClientRect(); L = Math.max(L, c.left); T = Math.max(T, c.top); R = Math.min(R, c.right); B = Math.min(B, c.bottom); }
    }
    return R - L > 1 && B - T > 1 ? { L, T: T + scrollY, R, B: B + scrollY } : null;
  };
  const sel = 'a,button,summary,label,input:not([type=hidden]),select,textarea,h1,h2,h3,h4,h5,h6,p,li,img,dt,dd,th,td,figcaption,.ad-tag';
  const items = [];
  for (const e of document.querySelectorAll(sel)) {
    if (skipTree(e)) continue;
    const s = style(e);
    if (s.position === 'absolute') continue; // badges, tips and visually hidden controls are placed on purpose
    const b = vis(e);
    if (!b) continue;
    const text = e.tagName === 'IMG' || e.tagName === 'INPUT' || (e.textContent || '').trim().length > 0;
    if (!text) continue;
    // a boxed thing (button, image, field, or anything with a background or border) is compared by its box;
    // plain text is compared line by line, so a full-width paragraph does not "overlap" an icon beside its text
    const boxed = /^(BUTTON|IMG|INPUT|SELECT|TEXTAREA)$/.test(e.tagName) || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || s.backgroundImage !== 'none';
    let rects = [b];
    if (!boxed) {
      const rg = document.createRange(); rg.selectNodeContents(e);
      rects = [...rg.getClientRects()].filter((q) => q.width > 1 && q.height > 1).map((q) => ({ L: Math.max(q.left, b.L), T: q.top + scrollY, R: Math.min(q.right, b.R), B: q.bottom + scrollY })).filter((q) => q.R - q.L > 1 && q.B - q.T > 1 && q.T >= b.T - 1 && q.B <= b.B + 1);
      if (!rects.length) continue;
    }
    items.push({ e, b: { L: Math.min(...rects.map((q) => q.L)), T: Math.min(...rects.map((q) => q.T)), R: Math.max(...rects.map((q) => q.R)), B: Math.max(...rects.map((q) => q.B)) }, rects });
  }
  items.sort((a, c) => a.b.T - c.b.T);
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    for (let j = i + 1; j < items.length; j++) {
      const c = items[j];
      if (c.b.T >= a.b.B - 1) break;
      if (a.e.contains(c.e) || c.e.contains(a.e)) continue;
      let area = 0, small = Infinity;
      for (const p of a.rects) for (const q of c.rects) {
        const w = Math.min(p.R, q.R) - Math.max(p.L, q.L);
        const h = Math.min(p.B, q.B) - Math.max(p.T, q.T);
        if (w > 2 && h > 3) { area = Math.max(area, w * h); small = Math.min(small, (p.R - p.L) * (p.B - p.T), (q.R - q.L) * (q.B - q.T)); }
      }
      if (area < 24 || area < 0.1 * small) continue;
      const key = label(a.e) + ' | ' + label(c.e);
      if (seen.has(key)) continue;
      seen.add(key);
      out.overlap.push({ a: label(a.e), b: label(c.e), px: Math.round(area), at: Math.round(Math.max(a.b.T, c.b.T)) });
      if (out.overlap.length >= 12) break;
    }
    if (out.overlap.length >= 12) break;
  }
  // wider than the screen
  const sw = document.documentElement.scrollWidth;
  if (sw > W + 1) out.hscroll.push({ what: 'page', scrollWidth: sw, screen: W });
  for (const e of document.body.querySelectorAll('*')) {
    if (out.hscroll.length >= 8) break;
    if (skipTree(e)) continue;
    const s = style(e);
    if (s.position === 'absolute') continue;
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (r.right > W + 1 || r.left < -1) {
      let clipped = false;
      for (let n = e.parentElement; n && n !== document.documentElement; n = n.parentElement) { const ps = style(n); if (ps.overflowX !== 'visible') { const c = n.getBoundingClientRect(); if (c.right <= W + 1 && c.left >= -1) { clipped = true; break; } } }
      if (!clipped) out.hscroll.push({ what: label(e), left: Math.round(r.left), right: Math.round(r.right), screen: W });
    }
  }
  // text that does not fit its box
  for (const e of document.body.querySelectorAll('a,button,p,li,h1,h2,h3,h4,span,div,summary,label,dd,dt')) {
    if (out.clipped.length >= 8) break;
    const s = style(e);
    if ((s.overflowX === 'visible' && s.overflowY === 'visible') || s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowY === 'auto' || s.overflowY === 'scroll') continue;
    if (skipTree(e) || !(e.textContent || '').trim()) continue;
    if (s.textOverflow === 'ellipsis') continue;
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 || e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 0 && s.overflowY !== 'visible') {
      if (e.clientWidth <= 2 || e.clientHeight <= 2) continue; // 1px boxes are screen-reader-only text
      out.clipped.push({ what: label(e), box: `${e.clientWidth}x${e.clientHeight}`, content: `${e.scrollWidth}x${e.scrollHeight}` });
    }
  }
  // card button rows must fill the card width and be equal within a line (Oded 2026-12-21)
  for (const c of document.querySelectorAll('.card')) {
    const l = c.querySelector('.card-links'), a = c.querySelector('.card-act');
    if (!l || !a || !l.getClientRects().length) continue;
    const L = l.getBoundingClientRect(), A = a.getBoundingClientRect();
    let why = Math.abs(L.left - A.left) > 1.5 || Math.abs(L.right - A.right) > 1.5 ? `row ${Math.round(L.left)}-${Math.round(L.right)} but card content ${Math.round(A.left)}-${Math.round(A.right)}` : '';
    const lines = {};
    for (const k of l.children) { const r = k.getBoundingClientRect(); (lines[Math.round(r.top / 4)] ??= []).push(r); }
    for (const v of Object.values(lines)) { const W = v.map((x) => x.width), H = v.map((x) => x.height); if (Math.max(...W) - Math.min(...W) > 1.5 || Math.max(...H) - Math.min(...H) > 1.5) why += ' buttons differ in size'; }
    if (why && out.cardrow.length < 6) out.cardrow.push({ what: (c.dataset.vendor || 'card') + ': ' + why.trim() });
  }
  for (const im of document.images) if (im.complete && im.naturalWidth === 0 && !skipTree(im) && im.getBoundingClientRect().width > 1) out.image.push({ what: label(im), src: (im.currentSrc || im.src).slice(0, 100) });
  return out;
}

const results = [];
const jobs = [];
for (const path of todo) for (const spec of specs) for (const state of (CONSENT ? ['banner-open', 'banner-declined'] : ['no-banner'])) jobs.push({ path, spec, width: spec.label, state });

async function runJob({ path, spec, width, state }, rec, hold) {
  const ctx = await (await getBrowser(spec.engine)).newContext(spec.opts);
  hold.ctx = ctx;
  if (CONSENT) await showBox(ctx);
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith('data:')) return route.continue();
    if (LIVE && new URL(u).host === new URL(BASE).host) return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => rec.console.push('js error: ' + String(e).slice(0, 140)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) rec.console.push('console: ' + m.text().slice(0, 140)); });
  page.on('response', (r) => { const u = r.url(); if (u.startsWith(BASE) && r.status() >= 400 && !/favicon/.test(u) && !(u === BASE + path && r.status() === wantStatus(path))) rec.console.push(`${r.status()} ${u.replace(BASE, '').slice(0, 100)}`); });
  try {
    await page.goto(BASE + path, { waitUntil: 'load' });
    await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' + (spec.css || '') });
    if (CONSENT) {
      await page.waitForSelector(REJECT, { state: 'visible', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(400); // the box slides in
      const btn = await page.$(REJECT);
      rec.banner = !!btn && (await btn.isVisible());
      if (state === 'banner-declined') {
        if (btn && rec.banner) { await btn.click(); await page.waitForTimeout(500); } else rec.error = 'consent box not shown, decline not clicked';
      }
    }
    // open every closed "terms" and similar details so their layout is checked too, then let lazy images load
    await page.evaluate(() => document.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; }));
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } scrollTo(0, 0); });
    await page.waitForTimeout(150);
    const f = await page.evaluate(inPage);
    Object.assign(rec, { overlap: f.overlap, hscroll: f.hscroll, clipped: f.clipped, image: f.image, cardrow: f.cardrow });
    if (SHOTS && (spec.mode === 'standard' || spec.mode === 'dark') && SHOT_WIDTHS.includes(spec.width) && state !== 'banner-open') {
      await page.evaluate(() => document.querySelectorAll('details[open]').forEach((d) => { d.open = false; }));
      await page.screenshot({ path: join(OUT, 'shots', `${path.replace(/^\/|\/$/g, '').replace(/\//g, '_') || 'home'}-${spec.mode === 'dark' ? 'dark-' : ''}${spec.width}.png`), fullPage: true });
    }
  } catch (e) { rec.error = String(e).slice(0, 200); }
  await ctx.close();
}

// A browser can stop answering, and page.evaluate has no time limit of its own: the scheduled run of 2026-12-28 hung until
// the job was cancelled at 60 minutes. Each run gets a deadline; a run that misses it is tried once more on a fresh
// browser, then reported under 'Runs with an error'.
const RUN_MS = Number(process.env.LAYOUT_RUN_MS || 120000);
const dropped = []; // browsers given up on; other runs may still be using them
async function guardedRun(job) {
  for (let attempt = 1; ; attempt += 1) {
    const rec = { url: job.path, width: job.width, state: job.state, overlap: [], hscroll: [], clipped: [], image: [], cardrow: [], console: [], banner: null, error: null };
    const hold = {};
    let timer;
    try {
      await Promise.race([runJob(job, rec, hold), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no answer in ${RUN_MS / 1000} s`)), RUN_MS); })]);
      results.push(rec);
      return;
    } catch (e) {
      const why = String(e.message || e).split('\n')[0].slice(0, 140);
      console.log(`::warning::layout run ${attempt} of 2 failed: ${job.path} ${job.width} ${job.state}: ${why}`);
      hold.ctx?.close().catch(() => {});
      const engine = job.spec.engine;
      if (browsers[engine]) { dropped.push(browsers[engine]); delete browsers[engine]; }
      if (attempt === 2) { results.push({ ...rec, error: why }); return; }
    } finally {
      clearTimeout(timer);
    }
  }
}
let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) await guardedRun(jobs[next++]); }));
// closing a hung browser can hang too: give it 10 s; process.exit below ends the rest
await Promise.race([Promise.allSettled([...dropped, ...Object.values(browsers)].map(async (b) => (await b).close())), new Promise((ok) => setTimeout(ok, 10000).unref())]);
server?.close();

results.sort((a, b) => a.url.localeCompare(b.url) || String(a.width).localeCompare(String(b.width), undefined, { numeric: true }) || a.state.localeCompare(b.state));
const kinds = ['overlap', 'hscroll', 'clipped', 'image', 'cardrow', 'console'];
const total = Object.fromEntries(kinds.map((k) => [k, results.reduce((n, r) => n + r[k].length, 0)]));
const blocking = kinds.reduce((n, k) => n + total[k], 0);
const date = new Date().toISOString().slice(0, 10);
const md = [`# Layout scan ${date} (${ENGINE})`, '',
  `${todo.length} pages x ${specs.length} screens (${specs.map((x) => x.label).join(', ')}) x ${CONSENT ? 'banner open and declined' : 'no banner'} = ${results.length} runs. Details are opened before measuring.`, '',
  `Findings: overlap ${total.overlap}, sideways overflow ${total.hscroll}, clipped text ${total.clipped}, broken images ${total.image}, card button rows ${total.cardrow}, console or request errors ${total.console}. Runs with an error: ${results.filter((r) => r.error).length}.${CONSENT ? ` Consent box seen in ${results.filter((r) => r.banner).length} of ${results.length} runs.` : ''}`, ''];
for (const k of kinds) {
  const hit = results.filter((r) => r[k].length);
  if (!hit.length) continue;
  md.push(`## ${k}`, '');
  const grouped = new Map();
  for (const r of hit) for (const f of r[k]) {
    const key = typeof f === 'string' ? f : k === 'overlap' ? `${f.a}  OVER  ${f.b}` : JSON.stringify({ ...f, left: undefined, right: undefined, scrollWidth: undefined, screen: undefined, px: undefined, at: undefined });
    const g = grouped.get(key) || { pages: new Set(), widths: new Set(), sample: f };
    g.pages.add(r.url); g.widths.add(r.width); grouped.set(key, g);
  }
  for (const [key, g] of [...grouped].sort((a, b) => b[1].pages.size - a[1].pages.size).slice(0, 40)) md.push(`- ${key.slice(0, 220)} | ${g.pages.size} page(s), widths ${[...g.widths].join(',')} | e.g. ${[...g.pages][0]}${k === 'hscroll' || k === 'overlap' ? ' ' + JSON.stringify(g.sample).slice(0, 140) : ''}`);
  md.push('');
}
const errs = results.filter((r) => r.error);
if (errs.length) md.push('## Runs with an error', '', ...errs.slice(0, 10).map((r) => `- ${r.url} ${r.width} ${r.state}: ${r.error}`), '');
writeFileSync(join(OUT, 'layout-report.json'), JSON.stringify({ date, engine: ENGINE, total, results }, null, 1));
writeFileSync(join(OUT, 'layout-report.md'), md.join('\n'));
console.log(md.join('\n'));
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `blocking=${blocking}\n`);
process.exit(process.env.LAYOUT_BLOCK === '1' && blocking > 0 ? 1 : 0);
