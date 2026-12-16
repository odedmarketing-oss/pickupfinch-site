// Ledger date refresh, pure helpers (no network, no browser). Used by scripts/ledger-date-refresh.mjs,
// scripts/check-dates-only.mjs and their tests. Plan 213ic-8 (Oded's D2, 2026-12-16).
// normalize, looksBlocked, robotsAllows, NON_TEXT_METHODS, pageKey and hostOf are copied unchanged from
// pickupfinch-ops scripts/lib/ledger-text.mjs (ops main be479c2); collectRows is the same walk plus `date_path`
// (which stored date a row's read date comes from). Keep them in step with the ops copy.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v) => typeof v === 'string' && DATE_RE.test(v) && Number.isFinite(Date.parse(v + 'T00:00:00Z'));
export const DATE_KEYS = new Set(['date', 'checked_on']);
export const SKIP_KEYS = new Set(['change_log']); // history, not reads (same rule as check-ledger-age.mjs)

// ---------- rows ----------

// One row per stored quote: any object with a string `url` and a `quote` (string or null) or a `quotes` array;
// a quote object without its own url is matched against the nearest ancestor that has one.
// date_path = JSON path of the date this row's read date is stored in (its own, its parent's, or the ancestor's).
export function collectRows(data, file) {
  const rows = [];
  const dp = (node, path) => (node && isDate(node.date) ? `${path}.date` : null);
  const walk = (node, path, ctx) => {
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, `${path}[${i}]`, ctx)); return; }
    if (!node || typeof node !== 'object') return;
    if (typeof node.url !== 'string' && typeof node.quote === 'string' && ctx) {
      rows.push({ file, url: ctx.url, method: node.method ?? ctx.method ?? null, path: `${path}.quote`, quote: node.quote, date_path: dp(node, path) ?? (node.date == null ? ctx.date_path : null) });
    }
    if (typeof node.url === 'string') ctx = { url: node.url, method: node.method ?? null, date_path: dp(node, path) };
    if (typeof node.url === 'string' && ('quote' in node || Array.isArray(node.quotes))) {
      const base = { file, url: node.url, method: node.method ?? null };
      if ('quote' in node) rows.push({ ...base, path: `${path}.quote`, quote: typeof node.quote === 'string' ? node.quote : null, date_path: dp(node, path) });
      if (Array.isArray(node.quotes)) {
        node.quotes.forEach((q, i) => {
          if (typeof q === 'string') rows.push({ ...base, path: `${path}.quotes[${i}]`, quote: q, date_path: dp(node, path) });
          else if (q && typeof q === 'object' && typeof q.quote === 'string') rows.push({ ...base, url: typeof q.url === 'string' ? q.url : node.url, path: `${path}.quotes[${i}].quote`, quote: q.quote, method: q.method ?? base.method, date_path: dp(q, `${path}.quotes[${i}]`) ?? (q.date == null ? dp(node, path) : null) });
        });
      }
    }
    for (const [k, v] of Object.entries(node)) {
      if (SKIP_KEYS.has(k)) continue; // change_log holds old quotes: history, never re-read
      if (k === 'quotes' && typeof node.url === 'string') continue; // already handled above
      walk(v, `${path}.${k}`, ctx);
    }
  };
  walk(data, '', null);
  return rows;
}

// Methods whose quote is not page text a script can read (an image, a logo, a hand calculation, a screenshot).
export const NON_TEXT_METHODS = new Set(['logo_image', 'image_file_name', 'logo_link', 'screenshot_by_hand', 'calculator_by_hand']);

export function pageKey(url) {
  try { const u = new URL(url); u.hash = ''; return u.toString(); } catch { return url; }
}
export function hostOf(url) {
  try { return new URL(url).host.toLowerCase(); } catch { return ''; }
}

// ---------- text ----------

// Normalize for matching: Unicode NFKC, curly quotes and dashes to plain ones, no-break and zero-width spaces,
// collapsed whitespace. Case is kept (a case-only difference is reported, never counted as a match).
export function normalize(s) {
  return String(s)
    .normalize('NFKC')
    .replace(/[‘’‚‛′´`]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[​‌‍⁠﻿­]/g, '')
    .replace(/[\s   ]+/g, ' ')
    .trim();
}
// Signs that the page we got is a bot check or block page, not the vendor's content.
export function looksBlocked(title, text) {
  const t = `${title || ''} ${String(text || '').slice(0, 3000)}`.toLowerCase();
  return /just a moment|attention required|verify you are human|are you a robot|access denied|request blocked|captcha|checking your browser|enable javascript and cookies to continue|pardon our interruption/.test(t);
}

// ---------- robots.txt ----------

// Minimal robots.txt reader: picks the group for our token, else '*'; longest matching rule wins, Allow wins ties.
export function robotsAllows(robotsTxt, token, path) {
  const groups = [];
  let cur = null, lastWasAgent = false;
  for (const raw of String(robotsTxt || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase()); lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ allow: key === 'allow', pattern: val });
    }
  }
  const tok = token.toLowerCase();
  const group = groups.find((g) => g.agents.some((a) => a !== '*' && tok.includes(a))) || groups.find((g) => g.agents.includes('*'));
  if (!group) return true;
  let best = null;
  for (const r of group.rules) {
    if (!r.pattern) continue; // empty Disallow = allow all
    if (!robotsPatternMatches(r.pattern, path)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}
function robotsPatternMatches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = new RegExp('^' + body.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (anchored ? '$' : ''));
  return re.test(path);
}

// Word-for-word only: the stored quote is on the page as-is, or as-is once all spaces are ignored (a script joins
// text nodes with spaces, so "<b>$</b>29" reads "$ 29"). Case must match. Anything else is not a match.
export function strictMatch(quote, pageNorm, pageSquashed) {
  const q = normalize(quote ?? '');
  if (!q) return false;
  return pageNorm.includes(q) || (pageSquashed ?? pageNorm.replace(/ /g, '')).includes(q.replace(/ /g, ''));
}

// ---------- where the dates sit in the file text ----------

// Scan raw JSON text and return Map(path -> { start, end, value }) for every "date" / "checked_on" string value
// that is a YYYY-MM-DD date and is not inside a change_log. start/end are offsets of the 10 date characters, so a
// date can be replaced in place and nothing else in the file moves. Paths look like `.plans[0].sources[2].date`.
export function scanDates(text) {
  const out = new Map();
  let i = 0;
  const ws = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  const str = () => { // at opening quote; returns [rawStart, rawEnd) of the content
    const s = ++i;
    while (text[i] !== '"') { if (text[i] === '\\') i++; i++; if (i > text.length) throw new Error('unterminated string'); }
    return [s, i++];
  };
  const value = (path, skip, key) => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; ws();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws(); const [ks, ke] = str(); const k = JSON.parse(`"${text.slice(ks, ke)}"`); ws();
        if (text[i++] !== ':') throw new Error(`expected : at ${i}`);
        value(`${path}.${k}`, skip || SKIP_KEYS.has(k), k); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return; }
        throw new Error(`expected , or } at ${i}`);
      }
    } else if (c === '[') {
      i++; ws();
      if (text[i] === ']') { i++; return; }
      for (let n = 0; ; n++) {
        value(`${path}[${n}]`, skip, null); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return; }
        throw new Error(`expected , or ] at ${i}`);
      }
    } else if (c === '"') {
      const [s, e] = str();
      const v = text.slice(s, e);
      if (!skip && key && DATE_KEYS.has(key) && isDate(v)) out.set(path, { start: s, end: e, value: v });
    } else {
      const m = /^(-?\d+(\.\d+)?([eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 40));
      if (!m) throw new Error(`unexpected character at ${i}`);
      i += m[0].length;
    }
  };
  value('', false, null); ws();
  if (i !== text.length) throw new Error(`trailing text at ${i}`);
  return out;
}

// ---------- which dates may move ----------

const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

// Dates that are worth a re-read: every row that stores its read date there is a page-text row, and the date is
// at least minAgeDays old. Returns Map(date_path -> rows).
export function candidates(rows, dates, today, minAgeDays) {
  const byDate = new Map();
  for (const r of rows) { if (!r.date_path) continue; if (!byDate.has(r.date_path)) byDate.set(r.date_path, []); byDate.get(r.date_path).push(r); }
  const out = new Map();
  for (const [p, rs] of byDate) {
    const d = dates.get(p);
    if (!d || dayDiff(d.value, today) < minAgeDays) continue;
    if (rs.some((r) => NON_TEXT_METHODS.has(r.method) || typeof r.quote !== 'string')) continue;
    out.set(p, rs);
  }
  return out;
}

// Decide the edits for one file. matched(row) -> true only when the row's quote was found word for word on its page
// in this run. A date moves only if EVERY row that stores its read date there matched. A plan's checked_on then
// follows its sources: it becomes the oldest date left under that plan, and only ever moves forward.
// Returns Map(path -> newDate).
export function decideEdits(cand, dates, matched, today) {
  const edits = new Map();
  for (const [p, rs] of cand) if (rs.every(matched) && dates.get(p).value < today) edits.set(p, today);
  if (!edits.size) return edits;
  for (const [p, d] of dates) {
    if (!p.endsWith('.checked_on')) continue;
    const root = p.slice(0, -'.checked_on'.length);
    let min = null;
    for (const [q, e] of dates) {
      if (q === p || !(q.startsWith(root + '.') || q.startsWith(root + '['))) continue;
      const v = edits.get(q) ?? e.value;
      if (min === null || v < min) min = v;
    }
    if (min !== null && min > d.value) edits.set(p, min);
  }
  return edits;
}

export function applyEdits(text, dates, edits) {
  let out = text;
  for (const [p, v] of [...edits].sort((a, b) => dates.get(b[0]).start - dates.get(a[0]).start)) {
    const d = dates.get(p);
    out = out.slice(0, d.start) + v + out.slice(d.end);
  }
  return out;
}

// ---------- the "dates only" test ----------

// Compare two versions of one data file. Returns a list of problems; empty = the only differences are read dates
// ("date" / "checked_on" outside change_log) that moved forward to a real date not after `today`.
export function datesOnlyProblems(beforeText, afterText, today) {
  let a, b;
  try { a = JSON.parse(beforeText); b = JSON.parse(afterText); } catch (e) { return [`not valid JSON (${e.message})`]; }
  const problems = [];
  let moved = 0;
  const walk = (x, y, path, key, skip) => {
    if (problems.length > 20) return;
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) { problems.push(`${path}: list changed`); return; }
      x.forEach((v, i) => walk(v, y[i], `${path}[${i}]`, null, skip)); return;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object') {
      const kx = Object.keys(x), ky = Object.keys(y);
      if (kx.length !== ky.length || kx.some((k, i) => k !== ky[i])) { problems.push(`${path}: keys changed`); return; }
      for (const k of kx) walk(x[k], y[k], `${path}.${k}`, k, skip || SKIP_KEYS.has(k)); return;
    }
    if (x === y) return;
    if (skip || !key || !DATE_KEYS.has(key)) { problems.push(`${path}: value changed (not a read date)`); return; }
    if (!isDate(x) || !isDate(y)) { problems.push(`${path}: not a YYYY-MM-DD date`); return; }
    if (y <= x) { problems.push(`${path}: date moved back (${x} -> ${y})`); return; }
    if (y > today) { problems.push(`${path}: date is in the future (${y})`); return; }
    moved++;
  };
  walk(a, b, '', null, false);
  if (!problems.length && beforeText.length !== afterText.length) problems.push('file length changed (formatting touched)');
  return Object.assign(problems, { moved });
}
