// Page reader for the code-only ledger scripts: scripts/ledger-date-refresh.mjs and scripts/factcheck-prepass.mjs
// both use this one copy. pickupfinch-ops scripts/ledger-match.mjs keeps its own copy of the reader core (TOKEN,
// UA_SUFFIX, robotsOk, pdfText, EXTRACT, readPage); tests/cases/readerdrift.mjs pins a fingerprint of that core, and
// pickupfinch-ops scripts/ledger-match.test.mjs pins the same value, so a change on one side fails a test until the
// other side is changed the same way (Plan 213ii-12). One page load per host at a time, >= gapMs between loads on a
// host, robots.txt respected for its own token, user agent names itself, a bot check is never worked around (such
// a page is "could not read").
import { execFileSync } from 'node:child_process';
import { hostOf, looksBlocked, robotsAllows } from './ledger-dates.mjs';

export const TOKEN = 'PickupFinchLedgerCheck';
const UA_SUFFIX = ` ${TOKEN}/1.0 (+https://pickupfinch.com/)`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const robotsCache = new Map();

async function robotsOk(url) {
  const u = new URL(url);
  const key = `${u.protocol}//${u.host}`;
  if (!robotsCache.has(key)) {
    let txt = '';
    try {
      const res = await fetch(`${key}/robots.txt`, { headers: { 'user-agent': `Mozilla/5.0${UA_SUFFIX}` }, signal: AbortSignal.timeout(15000) });
      txt = res.ok ? await res.text() : '';
    } catch { txt = ''; }
    robotsCache.set(key, txt);
  }
  return robotsAllows(robotsCache.get(key), TOKEN, u.pathname + u.search);
}

// PDF text in reading order. '-layout' was dropped (2026-12-11, first real run): it puts lines of side-by-side
// columns on one line, so quotes from two-column PDFs (e.g. vendor terms) were wrongly NOT FOUND. Default mode
// and '-raw' both keep each column's sentences together; both are read and joined.
function pdfText(buf) {
  const out = [];
  for (const mode of [[], ['-raw']]) {
    try { out.push(execFileSync('pdftotext', [...mode, '-q', '-', '-'], { input: buf, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })); } catch {}
  }
  return out.length ? out.join('\n') : null;
}

// Text of the whole document: every text node (open shadow roots included), joined with spaces;
// script/style/noscript/template skipped; attribute text (aria-label, title, alt, placeholder) appended.
const EXTRACT = () => {
  const out = [];
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME']);
  const filter = { acceptNode: (n) => (n.nodeType === 1 && skip.has(n.tagName.toUpperCase()) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) };
  const visit = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, filter);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) {
        for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = n.getAttribute(a); if (v) out.push(v); }
        if (n.shadowRoot) visit(n.shadowRoot);
      } else if (n.nodeValue && n.nodeValue.trim()) out.push(n.nodeValue);
    }
  };
  visit(document.body || document.documentElement);
  return { title: document.title, text: out.join(' ') };
};

async function readPage(context, url) {
  const readAt = new Date().toISOString();
  try {
    if (!(await robotsOk(url))) return { ok: false, reason: 'robots.txt disallows this script', readAt };
  } catch {}
  const isPdf = /\.pdf($|\?)/i.test(new URL(url).pathname);
  if (isPdf) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': `Mozilla/5.0${UA_SUFFIX}` }, signal: AbortSignal.timeout(45000), redirect: 'follow' });
      if (res.status === 404 || res.status === 410) return { ok: false, gone: true, status: res.status, reason: `HTTP ${res.status}`, readAt, finalUrl: res.url };
      if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${res.status}`, readAt, finalUrl: res.url };
      const text = pdfText(Buffer.from(await res.arrayBuffer()));
      if (text == null) return { ok: false, status: res.status, reason: 'PDF text could not be extracted', readAt, finalUrl: res.url };
      return { ok: true, status: res.status, text, readAt, finalUrl: res.url };
    } catch (e) { return { ok: false, reason: `fetch error: ${String(e.message || e).slice(0, 120)}`, readAt }; }
  }
  const page = await context.newPage();
  try {
    let resp;
    try { resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
    catch (e) { return { ok: false, reason: `load error: ${String(e.message || e).split('\n')[0].slice(0, 120)}`, readAt }; }
    const status = resp ? resp.status() : 0;
    if (status === 404 || status === 410) return { ok: false, gone: true, status, reason: `HTTP ${status}`, readAt, finalUrl: page.url() };
    if (status >= 400) return { ok: false, status, reason: `HTTP ${status}`, readAt, finalUrl: page.url() };
    try { await page.waitForLoadState('networkidle', { timeout: 10000 }); } catch {}
    // scroll the whole page: prices and FAQs can load on scroll
    try {
      await page.evaluate(async () => {
        const step = Math.max(400, window.innerHeight * 0.8);
        for (let y = 0, i = 0; y < document.body.scrollHeight && i < 60; y += step, i++) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(1500);
    } catch {}
    const ct = resp?.headers()['content-type'] || '';
    if (/application\/pdf/i.test(ct)) {
      const buf = await resp.body().catch(() => null);
      const text = buf ? pdfText(buf) : null;
      return text == null ? { ok: false, status, reason: 'PDF text could not be extracted', readAt, finalUrl: page.url() } : { ok: true, status, text, readAt, finalUrl: page.url() };
    }
    const { title, text } = await page.evaluate(EXTRACT);
    if (looksBlocked(title, text) && text.length < 20000) return { ok: false, status, reason: 'bot check or block page', readAt, finalUrl: page.url() };
    return { ok: true, status, text, readAt, finalUrl: page.url() };
  } finally { await page.close().catch(() => {}); }
}

// Reads every URL in pageList; returns Map(url -> { ok, text?, reason?, status?, finalUrl?, readAt? }).
// Exits the process with code 2 if Playwright is missing.
export async function readPages(pageList, { gapMs = 2000, concurrency = 3, log = console.log } = {}) {
  const out = new Map();
  if (!pageList.length) return out;
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright is not installed'); process.exit(2); } }
  const hosts = new Map();
  for (const u of pageList) { const h = hostOf(u); if (!hosts.has(h)) hosts.set(h, []); hosts.get(h).push(u); }
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const probe = await browser.newContext();
  const baseUa = await (await probe.newPage()).evaluate(() => navigator.userAgent);
  await probe.close();
  const context = await browser.newContext({ userAgent: baseUa + UA_SUFFIX, locale: 'en-US', timezoneId: 'America/New_York', viewport: { width: 1280, height: 900 } });
  await context.route('**/*', (route) => (['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
  const queue = [...hosts.values()];
  let done = 0;
  async function worker() {
    while (queue.length) {
      for (const u of queue.shift()) {
        let r;
        try { r = await readPage(context, u); } catch (e) { r = { ok: false, reason: `read error: ${String(e.message || e).slice(0, 120)}` }; }
        out.set(u, r);
        if (++done % 25 === 0) log(`read ${done}/${pageList.length} pages`);
        await sleep(gapMs);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  await browser.close();
  return out;
}
