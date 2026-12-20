// Rules in scripts/indexnow.mjs (which live URLs a merge sends to IndexNow). Pure function, no network.
import { urlsFor, changedPages, fileFor } from '../../scripts/indexnow.mjs';
const S = 'https://pickupfinch.com';
const ALL = [`${S}/`, `${S}/about/`, `${S}/privacy/`, `${S}/author/oded-vilner/`, `${S}/hvac-answering-service/`];
export const indexnow = {
  name: 'indexnow',
  async run({ check }) {
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    check('page change sends that page', eq(urlsFor(['src/pages/hvac-answering-service.astro'], ALL), [`${S}/hvac-answering-service/`]));
    check('home page maps to /', eq(urlsFor(['src/pages/index.astro'], ALL), [`${S}/`]));
    check('nested author page maps correctly', eq(urlsFor(['src/pages/author/oded-vilner.astro'], ALL), [`${S}/author/oded-vilner/`]));
    check('legal text change sends /privacy/', eq(urlsFor(['src/legal/termly-privacy-policy.html'], ALL), [`${S}/privacy/`]));
    check('layout change sends every sitemap URL', eq(urlsFor(['src/layouts/Base.astro'], ALL), [...ALL].sort()));
    check('data change sends every sitemap URL', eq(urlsFor(['data/vendors.json'], ALL), [...ALL].sort()));
    check('tests, scripts and workflows send nothing', eq(urlsFor(['tests/run.mjs', 'scripts/x.mjs', '.github/workflows/ci.yml', 'README.md'], ALL), []));
    check('404 page is never sent', eq(urlsFor(['src/pages/404.astro'], ALL), []));
    check('fileFor maps home and nested pages', fileFor(`${S}/`) === 'index.html' && fileFor(`${S}/author/oded-vilner/`) === 'author/oded-vilner/index.html');
    const files = { now: { 'index.html': 'A', 'about/index.html': 'B2', 'privacy/index.html': 'C', 'author/oded-vilner/index.html': 'D', 'hvac-answering-service/index.html': 'E' },
      old: { 'index.html': 'A', 'about/index.html': 'B', 'privacy/index.html': 'C', 'author/oded-vilner/index.html': 'D' } };
    const read = (dir, f) => (f in files[dir] ? files[dir][f] : null);
    check('compare sends only changed and new pages', eq(changedPages(ALL, read, 'now', 'old'), [`${S}/about/`, `${S}/hvac-answering-service/`]));
    check('compare with identical builds sends nothing', eq(changedPages(ALL, (d, f) => files.now[f] ?? null, 'now', 'old'), []));
    check('URL not in sitemap is dropped', eq(urlsFor(['src/pages/not-built-yet.astro'], ALL), []));
  },
};
