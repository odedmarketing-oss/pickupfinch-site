// Rules in scripts/check-dist.mjs (basic page rules + affiliate hosts).
const S = 'scripts/check-dist.mjs';
export const dist = {
  name: 'check-dist',
  async run({ html, makeSite, run, expectRun }) {
    const go = (files, env) => { const s = makeSite(files); return run(S, ['--dist', s.dist, '--hosts', s.hosts], env); };
    const AFF = '<a href="https://partner.example/go" rel="sponsored nofollow">Try it</a>';

    expectRun('good home page passes', go({ 'index.html': html() }), { code: 0, includes: ['CHECK PASSED'] });
    expectRun('title over 60 chars fails', go({ 'index.html': html({ title: 'x'.repeat(61) }) }), { code: 1, includes: ['title 61 chars'] });
    expectRun('meta over 155 chars fails', go({ 'index.html': html({ desc: 'x'.repeat(156) }) }), { code: 1, includes: ['meta description 156'] });
    expectRun('two H1 fails', go({ 'index.html': html({ body: '<h1>A</h1><h1>B</h1>' }) }), { code: 1, includes: ['exactly one <h1>'] });
    expectRun('broken internal link fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="/nope/">x</a>' }) }), { code: 1, includes: ['broken internal link /nope/'] });
    expectRun('canonical mismatch fails', go({ 'index.html': html({ canonical: 'https://pickupfinch.com/other/' }) }), { code: 1, includes: ['canonical mismatch'] });
    expectRun('noindex on production fails', go({ 'index.html': html({ robots: 'noindex, nofollow' }) }), { code: 1, includes: ['noindex on a production page'] });
    expectRun('index on preview build fails', go({ 'index.html': html() }, { PUBLIC_ENV: '' }), { code: 1, includes: ['preview build must be noindex'] });
    expectRun('experience phrase fails', go({ 'index.html': html({ body: '<h1>A</h1><p>We tested it.</p>' }) }), { code: 1, includes: ['experience phrase'] });
    expectRun('experience phrase allowed on tested page', go({ 'index.html': html({ body: '<h1>A</h1><p data-track="tested">We tested it.</p>' }) }), { code: 0 });

    expectRun('affiliate link without rel=sponsored fails', go({ 'index.html': html({ body: '<h1>A</h1><div data-disclosure>Ad</div><a href="https://partner.example/go">x</a>' }) }), { code: 1, includes: ['rel="sponsored"'] });
    expectRun('affiliate link without disclosure above fails', go({ 'index.html': html({ body: `<h1>A</h1>${AFF}` }) }), { code: 1, includes: ['data-disclosure'] });
    expectRun('disclosure after the link still fails', go({ 'index.html': html({ body: `<h1>A</h1>${AFF}<div data-disclosure>Ad</div>` }) }), { code: 1, includes: ['data-disclosure'] });
    expectRun('affiliate link with rel and disclosure passes', go({ 'index.html': html({ body: `<h1>A</h1><div data-disclosure>Ad</div>${AFF}` }) }), { code: 0 });
    expectRun('affiliate subdomain is matched', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://track.partner.example/x">x</a>' }) }), { code: 1, includes: ['rel="sponsored"'] });
    expectRun('non-affiliate external link is not an affiliate link', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://other.example/x">x</a>' }) }), { code: 0 });
    // per-card rule (Plan 213gt-6): each card or section with an affiliate link carries its own disclosure
    const CARD = (inner) => `<article>${inner}</article>`;
    const D = '<p data-disclosure>Ad</p>';
    expectRun('card with its own disclosure above the link passes', go({ 'index.html': html({ body: `<h1>A</h1>${CARD(D + AFF)}${CARD(D + AFF)}` }) }), { code: 0 });
    expectRun('second card without disclosure fails even if the first has one', go({ 'index.html': html({ body: `<h1>A</h1>${CARD(D + AFF)}${CARD(AFF)}` }) }), { code: 1, includes: ['data-disclosure in its <article>'] });
    expectRun('page-level disclosure does not cover a card', go({ 'index.html': html({ body: `<h1>A</h1>${D}${CARD(AFF)}` }) }), { code: 1, includes: ['data-disclosure in its <article>'] });
    expectRun('disclosure after the link inside the card still fails', go({ 'index.html': html({ body: `<h1>A</h1>${CARD(AFF + D)}` }) }), { code: 1, includes: ['data-disclosure'] });
    expectRun('data-disclosure attribute on the card itself passes', go({ 'index.html': html({ body: `<h1>A</h1><article data-disclosure>${AFF}</article>` }) }), { code: 0 });
    expectRun('class card and data-card count as cards', go({ 'index.html': html({ body: `<h1>A</h1>${D}<div class="plan card x">${AFF}</div><div data-card>${AFF}</div>` }) }), { code: 1, includes: ['data-disclosure in its <div>'] });
    expectRun('list item is a card: disclosure inside it passes', go({ 'index.html': html({ body: `<h1>A</h1><ul><li>${D}${AFF}</li><li>${D}${AFF}</li></ul>` }) }), { code: 0 });
    expectRun('nested card uses the nearest card', go({ 'index.html': html({ body: `<h1>A</h1><section>${D}<article>${AFF}</article></section>` }) }), { code: 1, includes: ['data-disclosure in its <article>'] });
    expectRun('affiliate links in markup comments and scripts are ignored', go({ 'index.html': html({ body: `<h1>A</h1><!-- <article>${AFF}</article> --><script>var x='<article>${AFF}</article>'</script>` }) }), { code: 0 });

    const TERMLY = '<script async src="https://app.termly.io/resource-blocker/x?autoBlock=off"></script>';
    const GTAG = '<script async src="https://www.googletagmanager.com/gtag/js?id=G-X"></script>';
    expectRun('Google tag in server HTML fails', go({ 'index.html': html({ head: TERMLY + GTAG }) }), { code: 1, includes: ['Google tag in server HTML'] });
    expectRun('consent-gated loader text (no script src) passes', go({ 'index.html': html({ head: TERMLY + "<script>var u='https://www.googletagmanager.com/gtag/js?id=';</script>" }) }), { code: 0 });
    expectRun('other external script before Termly fails', go({ 'index.html': html({ head: '<script src="https://cdn.example/x.js"></script>' + TERMLY }) }), { code: 1, includes: ['first external script is not the Termly CMP'] });
    const priv = html({ path: '/privacy/', body: '<h1>Privacy</h1>' });
    expectRun('page without /privacy/ link fails once /privacy/ exists', go({ 'index.html': html(), 'privacy/index.html': priv }), { code: 1, includes: ['no link to /privacy/'] });
    expectRun('page with /privacy/ link passes', go({ 'index.html': html({ body: '<h1>A</h1><a href="/privacy/">Privacy policy</a>' }), 'privacy/index.html': priv, '404.html': html({ path: '/404/', body: '<h1>Not found</h1><a href="/privacy/">p</a>', canonical: 'https://pickupfinch.com/' }) }), { code: 0 });

    const TOC = (items) => `<nav class="toc" data-toc><p>On this page</p><ul>${items.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ul></nav>`;
    const H = '<h2 id="a">Prices</h2><p>x</p><h2 id="b">Where a vendor\'s pages disagree</h2>';
    expectRun('contents list matching the h2s after it passes', go({ 'index.html': html({ body: `<h1>A</h1><h2 id="q">Quick answer</h2>${TOC([['a', 'Prices'], ['b', 'Where a vendor&#39;s pages disagree']])}${H}` }) }), { code: 0 });
    expectRun('contents list missing a heading fails', go({ 'index.html': html({ body: `<h1>A</h1>${TOC([['a', 'Prices']])}${H}` }) }), { code: 1, includes: ['on-page contents list does not match'] });
    expectRun('contents list in the wrong order fails', go({ 'index.html': html({ body: `<h1>A</h1>${TOC([['b', "Where a vendor's pages disagree"], ['a', 'Prices']])}${H}` }) }), { code: 1, includes: ['on-page contents list does not match'] });
    expectRun('contents list with stale heading words fails', go({ 'index.html': html({ body: `<h1>A</h1>${TOC([['a', 'Prices and terms'], ['b', "Where a vendor's pages disagree"]])}${H}` }) }), { code: 1, includes: ['first difference: list "a|Prices and terms"'] });
    expectRun('empty contents list fails', go({ 'index.html': html({ body: `<h1>A</h1>${TOC([])}${H}` }) }), { code: 1, includes: ['on-page contents list is empty'] });

    expectRun('jump link to an id on the page passes', go({ 'index.html': html({ body: '<h1>A</h1><a href="#v-ruby">Ruby</a><h3 id="v-ruby">Ruby</h3>' }) }), { code: 0 });
    expectRun('jump link to a missing id fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="#v-rubi">Ruby</a><h3 id="v-ruby">Ruby</h3>' }) }), { code: 1, includes: ['jump link #v-rubi has no matching id'] });
    const noFile = makeSite({ 'index.html': html() });
    expectRun('missing affiliate hosts file fails (never silently empty)', run(S, ['--dist', noFile.dist, '--hosts', noFile.dir + '/nope.json']), { code: 1, includes: ['affiliate hosts file missing'] });
    const badHost = makeSite({ 'index.html': html() });
    expectRun('real repo hosts file loads and the gate is live (T22)', run(S, ['--dist', badHost.dist]), { code: 0, excludes: ['affiliate host list is empty'] });
    const sasBare = makeSite({ 'index.html': html({ body: '<h1>A</h1><a href="https://www.sascallcenter.com/free/?aff=x" rel="sponsored">SAS</a>' }) });
    expectRun('real hosts file: SAS link without disclosure fails', run(S, ['--dist', sasBare.dist]), { code: 1, includes: ['no data-disclosure'] });
    const sasOk = makeSite({ 'index.html': html({ body: '<h1>A</h1><p data-disclosure>We earn a commission if you sign up through this link.</p><a href="https://www.sascallcenter.com/free/?aff=x" rel="sponsored">SAS</a>' }) });
    expectRun('real hosts file: SAS link with rel and disclosure passes', run(S, ['--dist', sasOk.dist]), { code: 0 });
    // "host?param" entries (Plan 213hk): the vendor's own site also holds the affiliate link; only links with the parameter count
    const P = { hosts: ['vendor.example?ref'] };
    const goP = (body) => { const s = makeSite({ 'index.html': html({ body }) }, P); return run(S, ['--dist', s.dist, '--hosts', s.hosts]); };
    expectRun('param host: plain source link is not an affiliate link', goP('<h1>A</h1><a href="https://vendor.example/pricing">vendor.example/pricing</a>'), { code: 0 });
    expectRun('param host: link with the parameter and no rel fails', goP('<h1>A</h1><div data-disclosure>Ad</div><a href="https://vendor.example/?ref=me">Visit</a>'), { code: 1, includes: ['rel="sponsored"'] });
    expectRun('param host: link with the parameter and no disclosure fails', goP('<h1>A</h1><a href="https://vendor.example/?ref=me" rel="sponsored">Visit</a>'), { code: 1, includes: ['data-disclosure'] });
    expectRun('param host: parameter after another one (&amp;) is still matched', goP('<h1>A</h1><a href="https://www.vendor.example/?x=1&amp;ref=me">Visit</a>'), { code: 1, includes: ['rel="sponsored"'] });
    expectRun('param host: parameter name in other letter case (?Ref=) is still matched', goP('<h1>A</h1><div data-disclosure>Ad</div><a href="https://vendor.example/?Ref=me">Visit</a>'), { code: 1, includes: ['rel="sponsored"'] });
    expectRun('param host: other parameter that only contains the name (?referrer=) is not matched', goP('<h1>A</h1><a href="https://vendor.example/?referrer=x">vendor.example</a>'), { code: 0 });
    expectRun('param host: link with rel and disclosure passes', goP('<h1>A</h1><div data-disclosure>Ad</div><a href="https://vendor.example/?ref=me" rel="sponsored nofollow">Visit</a>'), { code: 0 });
    const badEntry = makeSite({ 'index.html': html() }, { hosts: ['vendor.example?'] });
    expectRun('param host: empty parameter name fails', run(S, ['--dist', badEntry.dist, '--hosts', badEntry.hosts]), { code: 1, includes: ['invalid affiliate host'] });
    const rosiePlain = makeSite({ 'index.html': html({ body: '<h1>A</h1><a href="https://heyrosie.com/pricing">heyrosie.com/pricing</a><a href="https://serviceagent.ai/pricing">serviceagent.ai/pricing</a>' }) });
    expectRun('real hosts file: plain Rosie and ServiceAgent source links pass', run(S, ['--dist', rosiePlain.dist]), { code: 0 });
    const rosieBare = makeSite({ 'index.html': html({ body: '<h1>A</h1><a href="https://heyrosie.com/?ref=x" rel="sponsored">Rosie</a>' }) });
    expectRun('real hosts file: Rosie ?ref link without disclosure fails', run(S, ['--dist', rosieBare.dist]), { code: 1, includes: ['no data-disclosure'] });
    const saBare = makeSite({ 'index.html': html({ body: '<h1>A</h1><p data-disclosure>x</p><a href="https://serviceagent.ai?via=x">ServiceAgent</a>' }) });
    expectRun('real hosts file: ServiceAgent ?via link without rel fails', run(S, ['--dist', saBare.dist]), { code: 1, includes: ['rel="sponsored"'] });
  },
};
