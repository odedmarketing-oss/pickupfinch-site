// Shared by the two page scans (a11y-scan.mjs, layout-scan.mjs): which pages to open, and which accessibility findings block.
// No browser here, so npm test covers it (tests/cases/scanpages.mjs).
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const NOT_FOUND_LOCAL = '/404.html'; // the built "Page not found" page: the local server answers 200 for the file itself
export const NOT_FOUND_LIVE = '/no-such-page-scan-check/'; // on the live site any unknown address shows it, with HTTP 404

// Every built page as a URL path, A to Z, plus the 404 page
export function builtPages(dist, { live = false } = {}) {
  const pages = [];
  (function walk(dir, url) {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p, `${url}${f}/`);
      else if (f === 'index.html') pages.push(url);
    }
  })(dist, '/');
  pages.sort();
  if (existsSync(join(dist, '404.html'))) pages.push(live ? NOT_FOUND_LIVE : NOT_FOUND_LOCAL);
  return pages;
}

export const wantStatus = (path) => (path === NOT_FOUND_LIVE ? 404 : 200);

// ONLY the known pattern (Oded A, 2026-12-21): on a phone, while the consent box is open, a tall table box (div.cmp-wrap)
// whose visible part sits under the box. Reported, not blocking. Every other obscured focus blocks, box open or not.
export const knownUnderBox = (r, f) => r.state === 'banner-open' && r.size === 'phone' && f.startsWith('div.cmp-wrap');

// Accessibility results -> how many findings block: critical and serious axe findings, obscured focus (minus the known
// pattern), and every run with an error (a run that failed proves nothing).
export function a11yBlocking(results) {
  let n = 0;
  for (const r of results) {
    for (const v of r.violations) if (v.impact === 'critical' || v.impact === 'serious') n += v.count;
    n += r.obscured.filter((f) => !knownUnderBox(r, f)).length;
    if (r.error) n += 1;
  }
  return n;
}
