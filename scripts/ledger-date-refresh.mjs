// Ledger date refresh (Plan 213ic-8, Oded's D2, 2026-12-16). Code only, no model.
// Re-reads the source page of every stored quote whose read date is at least --min-age-days old and moves that date
// to today ONLY when every quote that shares the date is on its page word for word right now (spaces ignored, case
// kept). A plan's checked_on then follows the oldest date left under that plan. Nothing else in data/ is touched:
// the 10 date characters are replaced in place, and the script re-checks its own output with the "dates only" test
// before it writes. Quotes that changed, pages that are gone or blocked, images, screenshots and hand calculations
// are left alone: their dates stay old until a person re-reads them in a chat (fact-checker rulebook, section 7).
// The page reader is the one from pickupfinch-ops scripts/ledger-match.mjs: one page load per host at a time,
// >= --gap-ms between loads, robots.txt respected for its own token, user agent names itself, a bot check is never
// worked around.
// It never commits, pushes or merges; the workflow does the branch and the pull request, a chat does the merge.
//
// Usage: node scripts/ledger-date-refresh.mjs [--dir data] [--today YYYY-MM-DD] [--min-age-days 10] [--only file.json]
//        [--limit-pages N] [--gap-ms 2000] [--concurrency 3] [--dry-run] [--report path.md]
//        [--pages-json file]   (tests only: { "<url>": "<page text>" } instead of opening pages)
// Exit 0 = ran (changed or not), 2 = could not run or failed its own check (nothing written).
import { readdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from './lib/site.mjs';
import {
  collectRows, pageKey, hostOf, normalize, strictMatch, looksBlocked, robotsAllows, scanDates, candidates, decideEdits, applyEdits, datesOnlyProblems,
} from './lib/ledger-dates.mjs';

const TOKEN = 'PickupFinchLedgerCheck';
const UA_SUFFIX = ` ${TOKEN}/1.0 (+https://pickupfinch.com/)`;
const A = parseArgs(process.argv.slice(2), { dir: 'data', 'min-age-days': '10', 'gap-ms': '2000', concurrency: '3' });
const today = typeof A.today === 'string' ? A.today : new Date().toISOString().slice(0, 10);
const MIN_AGE = Number(A['min-age-days']);
const GAP_MS = Number(A['gap-ms']);
const CONC = Number(A.concurrency);
if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || !Number.isFinite(MIN_AGE) || MIN_AGE < 0) { console.error('bad --today or --min-age-days'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- what to re-read ----------
const files = []; // { name, text, dates, rows, cand }
for (const name of readdirSync(A.dir).filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json')).sort()) {
  if (typeof A.only === 'string' && name !== A.only) continue;
  const text = readFileSync(join(A.dir, name), 'utf8');
  let data, dates;
  try { data = JSON.parse(text); dates = scanDates(text); } catch (e) { console.error(`${name}: not valid JSON (${e.message})`); process.exit(2); }
  const rows = collectRows(data, name);
  files.push({ name, text, dates, rows, cand: candidates(rows, dates, today, MIN_AGE) });
}
const pages = new Map(); // pageKey -> url
for (const f of files) for (const rs of f.cand.values()) for (const r of rs) pages.set(pageKey(r.url), pageKey(r.url));
let pageList = [...pages.keys()];
if (A['limit-pages']) pageList = pageList.slice(0, Number(A['limit-pages']));
const hosts = new Map();
for (const u of pageList) { const h = hostOf(u); if (!hosts.has(h)) hosts.set(h, []); hosts.get(h).push(u); }

// ---------- reading ----------
const pageText = new Map(); // pageKey -> { ok, text?, squashed?, reason? }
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

async function readAll() {
  if (typeof A['pages-json'] === 'string') { // tests only
    const given = JSON.parse(readFileSync(A['pages-json'], 'utf8'));
    for (const u of pageList) pageText.set(u, u in given ? { ok: true, text: given[u] } : { ok: false, reason: 'page not given' });
    return;
  }
  if (!pageList.length) return;
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright is not installed'); process.exit(2); } }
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
        pageText.set(u, r);
        if (++done % 25 === 0) console.log(`read ${done}/${pageList.length} pages`);
        await sleep(GAP_MS);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, CONC) }, worker));
  await browser.close();
}

await readAll();
for (const p of pageText.values()) if (p.ok) { p.text = normalize(p.text); p.squashed = p.text.replace(/ /g, ''); }
const matched = (r) => { const p = pageText.get(pageKey(r.url)); return !!(p && p.ok && strictMatch(r.quote, p.text, p.squashed)); };

// ---------- decide, check, write ----------
const lines = [`Ledger date refresh (today ${today}; dates at least ${MIN_AGE} days old are re-read)`, '', '| file | stored dates | re-read | moved to today | checked_on moved | left alone |', '|---|---|---|---|---|---|'];
let movedTotal = 0, leftTotal = 0;
const left = []; // rows that kept their old date after a re-read
const writes = [];
for (const f of files) {
  const edits = decideEdits(f.cand, f.dates, matched, today);
  const co = [...edits.keys()].filter((p) => p.endsWith('.checked_on')).length;
  const kept = [...f.cand.keys()].filter((p) => !edits.has(p));
  for (const p of kept) for (const r of f.cand.get(p)) if (!matched(r)) { const pt = pageText.get(pageKey(r.url)); left.push(`| ${f.name} | ${r.path} | ${r.url} | ${pt ? (pt.ok ? 'quote not on the page word for word' : pt.reason) : 'page not read in this run'} |`); }
  movedTotal += edits.size; leftTotal += kept.length;
  lines.push(`| ${f.name} | ${f.dates.size} | ${f.cand.size} | ${edits.size - co} | ${co} | ${kept.length} |`);
  if (!edits.size) continue;
  const next = applyEdits(f.text, f.dates, edits);
  const problems = datesOnlyProblems(f.text, next, today);
  if (problems.length || problems.moved !== edits.size) { console.error(`${f.name}: own check failed, nothing written: ${problems.join('; ') || `moved ${problems.moved}, planned ${edits.size}`}`); process.exit(2); }
  writes.push([join(A.dir, f.name), next]);
}
lines.push('', `Pages opened: ${pageList.length}. Dates moved: ${movedTotal}. Dates re-read and left alone: ${leftTotal}.`);
lines.push('A moved date means: every quote stored under that date was found word for word on its source page in this run. It does not mean the rest of that page is unchanged, so the fact-checker reads a sample before a chat merges.');
if (left.length) lines.push('', `## Left alone (${left.length} quotes; a person re-reads these in a chat)`, '', '| file | path | url | why |', '|---|---|---|---|', ...left.slice(0, 400), ...(left.length > 400 ? [`| ... | ${left.length - 400} more | | |`] : []));
const out = lines.join('\n') + '\n';
if (!A['dry-run']) for (const [p, t] of writes) writeFileSync(p, t);
if (typeof A.report === 'string') writeFileSync(A.report, out);
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `moved=${A['dry-run'] ? 0 : movedTotal}\n`);
process.exit(0);
