// Sitemap <lastmod> comes only from the date the page shows.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pageLastmod, addLastmod } from '../../scripts/sitemap-lastmod.mjs';

export const lastmod = {
  name: 'lastmod',
  run({ makeSite, check }) {
    const ld = '<script type="application/ld+json">{"dateModified":"2026-12-28"}</script>';
    const byline = '<p class="byline">Last updated December 5, 2026</p>';
    check('lastmod: from JSON-LD dateModified', pageLastmod(ld) === '2026-12-28');
    check('lastmod: from the byline when there is no JSON-LD date', pageLastmod(byline) === '2026-12-05');
    check('lastmod: none for a page without a date', pageLastmod('<p>Updated May 1, 2026 in body text</p>') === null);

    const url = (p) => `<url><loc>https://pickupfinch.com${p}</loc></url>`;
    const { dist } = makeSite({ 'sitemap-0.xml': `<urlset>${url('/a/')}${url('/b/')}</urlset>`, 'a/index.html': ld, 'b/index.html': '<p>x</p>' });
    addLastmod(dist);
    const out = readFileSync(join(dist, 'sitemap-0.xml'), 'utf8');
    check('lastmod: dated page gets it, undated page does not', out === `<urlset><url><loc>https://pickupfinch.com/a/</loc><lastmod>2026-12-28</lastmod></url>${url('/b/')}</urlset>`, out);
  },
};
