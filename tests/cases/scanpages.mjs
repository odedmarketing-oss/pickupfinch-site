// The browser-free parts of the accessibility and layout scans (scripts/lib/scan-pages.mjs).
import { builtPages, wantStatus, a11yBlocking, NOT_FOUND_LIVE, NOT_FOUND_LOCAL } from '../../scripts/lib/scan-pages.mjs';
import { articlesFrom } from '../../src/lib/articles.mjs';
const run = (over = {}) => ({ url: '/', size: 'phone', state: 'banner-declined', violations: [], obscured: [], error: null, ...over });
const throws = (f, text) => { try { f(); return false; } catch (e) { return e.message.includes(text); } };

export const scanpages = {
  name: 'scanpages',
  async run({ html, makeSite, check }) {
    const s = makeSite({ 'index.html': html(), 'b/index.html': html({ path: '/b/' }), 'author/jane/index.html': html({ path: '/author/jane/' }) });
    check('every built page and the 404 page are scanned', JSON.stringify(builtPages(s.dist)) === JSON.stringify(['/', '/author/jane/', '/b/', NOT_FOUND_LOCAL]));
    check('the live scan opens an unknown address for the 404 page', builtPages(s.dist, { live: true }).at(-1) === NOT_FOUND_LIVE);
    check('only the live 404 address may answer 404', wantStatus(NOT_FOUND_LIVE) === 404 && wantStatus('/') === 200 && wantStatus(NOT_FOUND_LOCAL) === 200);
    check('clean runs do not block', a11yBlocking([run()]) === 0);
    check('critical and serious block by element count, moderate and minor do not', a11yBlocking([run({ violations: [{ impact: 'critical', count: 2 }, { impact: 'serious', count: 3 }, { impact: 'moderate', count: 4 }, { impact: 'minor', count: 5 }] })]) === 5);
    check('obscured focus blocks', a11yBlocking([run({ obscured: ['a.x "Link"'] })]) === 1);
    check('the known tall table under the open box on a phone does not block', a11yBlocking([run({ state: 'banner-open', obscured: ['div.cmp-wrap ""'] })]) === 0);
    check('the same table blocks on a desktop or after Reject', a11yBlocking([run({ state: 'banner-open', size: 'desktop', obscured: ['div.cmp-wrap ""'] }), run({ obscured: ['div.cmp-wrap ""'] })]) === 2);
    check('a run with an error blocks', a11yBlocking([run({ error: 'page answered HTTP 500' })]) === 1);

    // src/lib/articles.mjs: the author page's list
    const page = (name) => `<p class="byline">By <a href="/author/oded-vilner/">Oded Vilner</a></p>{ '@type': 'ListItem', position: 3, name: '${name}', item: pageUrl }`;
    const list = articlesFrom({ '../pages/how-we-review.astro': page('How we review'), '../pages/b.astro': page('Beta'), '../pages/a.astro': page('Alpha'), '../pages/best-small-business-answering-service.astro': page('Zed hub'), '../pages/contact.astro': '<h1>Contact</h1>' });
    check('author list: hub first, A to Z, method last, no byline = not listed', list.map((a) => a.label).join() === 'Zed hub,Alpha,Beta,How we review' && list[1].href === '/a/');
    check('author list: a byline page without its breadcrumb name stops the build', throws(() => articlesFrom({ '../pages/x.astro': '<p class="byline">By <a href="/author/oded-vilner/">' }), 'breadcrumb'));
  },
};
