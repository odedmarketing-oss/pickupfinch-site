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
    // C1 rules (Plan 213ip-30)
    expectRun('missing Open Graph tags fail', go({ 'index.html': html({ og: false }) }), { code: 1, includes: ['missing og:title', 'missing twitter:card'] });
    expectRun('og:url other than the canonical fails', go({ 'index.html': html({ head: '' }).replace('property="og:url" content="https://pickupfinch.com/"', 'property="og:url" content="https://pickupfinch.com/x/"') }), { code: 1, includes: ['differs from the canonical'] });
    expectRun('author byline without Article JSON-LD fails', go({ 'index.html': html({ ogType: 'article', body: '<h1>A</h1><p class="byline">By <a href="/author/x/">X</a></p>' }), 'author/x/index.html': html({ path: '/author/x/', ogType: 'profile', body: '<h1>X</h1><a href="/">h</a>' }) }), { code: 1, includes: ['author byline but no Article JSON-LD'] });
    expectRun('author byline with Article JSON-LD passes', go({ 'index.html': html({ ogType: 'article', head: '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"A"}</script>', body: '<h1>A</h1><p class="byline">By <a href="/author/x/">X</a></p>' }), 'author/x/index.html': html({ path: '/author/x/', ogType: 'profile', body: '<h1>X</h1><a href="/">h</a>' }) }), { code: 0 });
    expectRun('og:type article on a page without a byline fails', go({ 'index.html': html({ ogType: 'article' }) }), { code: 1, includes: ['should be "website"'] });
    const tinyPng = Buffer.alloc(24); tinyPng.writeUInt32BE(113, 16); tinyPng.writeUInt32BE(96, 20);
    expectRun('small og:image PNG fails', go({ 'index.html': html().replace('https://example.com/x.png', 'https://pickupfinch.com/images/s.png'), 'images/s.png': tinyPng }), { code: 1, includes: ['113x96 px'] });
    expectRun('missing og:image file fails', go({ 'index.html': html().replace('https://example.com/x.png', 'https://pickupfinch.com/images/none.png') }), { code: 1, includes: ['og:image file not in the build'] });
    expectRun('http internal link fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="http://pickupfinch.com/">x</a>' }) }), { code: 1, includes: ['points at a redirect'] });
    expectRun('www internal link fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://www.pickupfinch.com/">x</a>' }) }), { code: 1, includes: ['points at a redirect'] });
    expectRun('absolute internal link without slash fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://pickupfinch.com/about">x</a>' }) }), { code: 1, includes: ['without trailing slash'] });
    expectRun('absolute internal link to a file passes', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://pickupfinch.com/sitemap-index.xml">x</a>' }) }), { code: 0 });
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

    expectRun('jump link to an id on the page passes', go({ 'index.html': html({ body: '<h1>A</h1><a href="#v-ruby">Ruby</a><h2 id="v-ruby">Ruby</h2>' }) }), { code: 0 });
    expectRun('jump link to a missing id fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="#v-rubi">Ruby</a><h2 id="v-ruby">Ruby</h2>' }) }), { code: 1, includes: ['jump link #v-rubi has no matching id'] });
    // S5 page rules (Plan 213hj-2 STEP 5a): banned phrase, funding note, image alt, heading levels, orphan pages
    expectRun('"our experience with" fails on a research page', go({ 'index.html': html({ body: '<h1>A</h1><p>Our experience with Ruby was good.</p>' }) }), { code: 1, includes: ['experience phrase'] });
    const LIST = (inner) => `<h1>A</h1><article data-page-type="list">${inner}</article>`;
    const FUND = '<p class="funding" data-boilerplate>How this site is paid for: no affiliate links.</p>';
    const FUNDD = '<p class="funding" data-boilerplate data-disclosure>How this site is paid for: we earn a commission.</p>';
    expectRun('comparison page with one funding line above its h2 passes', go({ 'index.html': html({ body: LIST(`${FUND}<h2>Picks</h2>`) }) }), { code: 0 });
    expectRun('comparison page without a funding line fails', go({ 'index.html': html({ body: LIST('<h2>Picks</h2>') }) }), { code: 1, includes: ['exactly one class="funding" line (found 0)'] });
    expectRun('two funding lines fail', go({ 'index.html': html({ body: LIST(`${FUND}${FUND}<h2>Picks</h2>`) }) }), { code: 1, includes: ['(found 2)'] });
    expectRun('funding line below the first h2 fails', go({ 'index.html': html({ body: LIST(`<h2>Picks</h2>${FUND}`) }) }), { code: 1, includes: ['after the first <h2>'] });
    expectRun('affiliate links with a funding line that is not the disclosure fail', go({ 'index.html': html({ body: LIST(`${FUND}<h2>Picks</h2><article><p data-disclosure>Ad</p>${AFF}</article>`) }) }), { code: 1, includes: ['funding line is not the disclosure'] });
    expectRun('affiliate links with the funding line as the disclosure pass', go({ 'index.html': html({ body: LIST(`${FUNDD}<h2>Picks</h2><article><p data-disclosure>Ad</p>${AFF}</article>`) }) }), { code: 0 });
    expectRun('affiliate link above the funding line fails', go({ 'index.html': html({ body: LIST(`<div data-disclosure>Ad</div>${AFF}${FUNDD}<h2>Picks</h2>`) }) }), { code: 1, includes: ['after the first affiliate link'] });
    expectRun('stale disclosure on a page with no affiliate links fails', go({ 'index.html': html({ body: LIST(`${FUNDD}<h2>Picks</h2>`) }) }), { code: 1, includes: ['page has no affiliate links'] });
    expectRun('page that is not a comparison page needs no funding line', go({ 'index.html': html({ body: '<h1>About</h1><h2>Who</h2>' }) }), { code: 0 });
    expectRun('image without alt fails', go({ 'index.html': html({ body: '<h1>A</h1><img src="/x.webp">' }) }), { code: 1, includes: ['image without alt attribute: /x.webp'] });
    expectRun('image with empty alt (decorative) passes', go({ 'index.html': html({ body: '<h1>A</h1><img src="/x.webp" alt="">' }) }), { code: 0 });
    expectRun('skipped heading level fails', go({ 'index.html': html({ body: '<h1>A</h1><h2>B</h2><h4>C</h4>' }) }), { code: 1, includes: ['heading level skipped: <h2> then <h4>'] });
    expectRun('going back up a level passes', go({ 'index.html': html({ body: '<h1>A</h1><h2>B</h2><h3>C</h3><h2>D</h2>' }) }), { code: 0 });
    expectRun('heading before the h1 fails', go({ 'index.html': html({ body: '<h2>B</h2><h1>A</h1>' }) }), { code: 1, includes: ['first heading is <h2>'] });
    expectRun('page no other page links to fails as orphan', go({ 'index.html': html(), 'x/index.html': html({ path: '/x/' }) }), { code: 1, includes: ['/x/: orphan page'] });
    expectRun('page linked from another page is not an orphan', go({ 'index.html': html({ body: '<h1>A</h1><a href="/x/">x</a>' }), 'x/index.html': html({ path: '/x/' }) }), { code: 0 });
    expectRun('a link in a markup comment does not count against orphans', go({ 'index.html': html({ body: '<h1>A</h1><!-- <a href="/x/">x</a> -->' }), 'x/index.html': html({ path: '/x/' }) }), { code: 1, includes: ['/x/: orphan page'] });
    expectRun('a page linking only to itself is still an orphan', go({ 'index.html': html(), 'x/index.html': html({ path: '/x/', body: '<h1>X</h1><a href="/x/">x</a>' }) }), { code: 1, includes: ['/x/: orphan page'] });
    // gate polish (Plan 213hm, step 7): nested tags in address link text, boolean alt, orphan links with #/? or absolute URL, funding rule on rendered markup
    expectRun('address link text inside a nested tag is still checked', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://other.example/p"><code>wrong.example/p</code></a>' }) }), { code: 1, includes: ['link text host "wrong.example"'] });
    expectRun('address link text with a trailing slash inside a nested tag fails', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://other.example/p/"><span>other.example/p/</span></a>' }) }), { code: 1, includes: ['link text ends with a slash'] });
    expectRun('boolean alt attribute counts as alt', go({ 'index.html': html({ body: '<h1>A</h1><img src="/x.webp" alt>' }) }), { code: 0 });
    expectRun('the word alt inside another attribute value is not an alt attribute', go({ 'index.html': html({ body: '<h1>A</h1><img src="/x.webp" title="no alt here">' }) }), { code: 1, includes: ['image without alt attribute'] });
    expectRun('a link with a #fragment counts against orphans', go({ 'index.html': html({ body: '<h1>A</h1><a href="/x/#part">x</a>' }), 'x/index.html': html({ path: '/x/', body: '<h1>X</h1><h2 id="part">P</h2>' }) }), { code: 0 });
    expectRun('an absolute pickupfinch.com link counts against orphans', go({ 'index.html': html({ body: '<h1>A</h1><a href="https://pickupfinch.com/x/">x</a>' }), 'x/index.html': html({ path: '/x/' }) }), { code: 0 });
    expectRun('a commented-out affiliate link does not force the disclosure on the funding line', go({ 'index.html': html({ body: `<h1>A</h1><article data-page-type="list"><p class="funding">How this site is paid for: no affiliate links.</p><!-- ${AFF} --><h2>Picks</h2></article>` }) }), { code: 0 });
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
