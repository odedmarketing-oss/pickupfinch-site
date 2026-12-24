// Every page with an author byline, read from the page sources at build time, so the author page's list and the 404 page
// can never miss a new page (Plan 213ip-174, trust pages). The label is the page's own breadcrumb name.
const BYLINE = /class="byline">By <a href="\/author\/oded-vilner\/">/;
const HUB = '/best-small-business-answering-service/';
const METHOD = '/how-we-review/';

// sources: { '../pages/<slug>.astro': '<file text>' } -> [{ href, label }], main comparison first, method page last, the rest A to Z
export function articlesFrom(sources) {
  const out = [];
  for (const [file, text] of Object.entries(sources)) {
    if (!BYLINE.test(text)) continue;
    const href = `/${file.split('/').pop().replace(/\.astro$/, '')}/`;
    const names = [...text.matchAll(/'@type': 'ListItem', position: \d+, name: '([^']+)', item: pageUrl/g)].map((m) => m[1]);
    if (names.length !== 1) throw new Error(`${file}: byline but ${names.length} breadcrumb names for the page itself (needs 1)`);
    out.push({ href, label: names[0] });
  }
  const rank = (a) => (a.href === HUB ? 0 : a.href === METHOD ? 2 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, 'en'));
}
