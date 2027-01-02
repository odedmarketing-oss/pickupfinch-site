// Adds <lastmod> to the built sitemap (Plan: indexing gaps, 2027-01-02). The date is the one the page itself shows:
// its JSON-LD dateModified, else its byline's "Updated" / "Last updated" date. A page that shows neither gets no
// <lastmod>: no build date or git date is ever used, so the sitemap never claims a change the page does not show.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function pageLastmod(html) {
  const ld = [...html.matchAll(/"dateModified":"(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]).sort();
  if (ld.length) return ld.at(-1);
  const byline = html.match(/<p\b[^>]*class="byline"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<[^>]+>/g, '') ?? '';
  const m = byline.match(new RegExp(`(?:Last updated|Updated) (${MONTHS.join('|')}) (\\d{1,2}), (\\d{4})`));
  return m ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

export function addLastmod(dist) {
  const file = join(dist, 'sitemap-0.xml');
  let dated = 0;
  const out = readFileSync(file, 'utf8').replace(/<url><loc>([^<]+)<\/loc>/g, (whole, url) => {
    const path = new URL(url).pathname.replace(/^\/+/, '');
    const date = pageLastmod(readFileSync(join(dist, path, 'index.html'), 'utf8'));
    if (!date) return whole;
    dated++;
    return `${whole}<lastmod>${date}</lastmod>`;
  });
  // Every article page shows a date, so none at all means the markup changed under us: fail the build.
  if (!dated) throw new Error('sitemap lastmod: no page date found');
  writeFileSync(file, out);
  return dated;
}
