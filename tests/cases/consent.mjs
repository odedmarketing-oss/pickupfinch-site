// GA4 switch in src/layouts/Base.astro (decision C1, basic consent mode). Runs the inline script from the built
// dist/index.html in a sandbox with a fake browser, so the real shipped code is what is tested. Needs a prior build.
// The consent box itself (src/consent/box.mjs) is tested in a real browser: scripts/consent-banner-check.mjs.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../lib.mjs';
import { TEXT } from '../../src/consent/text.mjs';

const ID = 'ga-disable-G-LPM33092X4';
function loaderSource(html) {
  const m = html.match(/<script>(\(function\(\)\{const GA4_ID[\s\S]*?)<\/script>/);
  return m ? m[1] : null;
}
// one page view; calls = what the consent box reports, in order (true = analytics accepted)
function visit(src, calls, { prod = true, gpc = false, cookie = '' } = {}) {
  const appended = [];
  const window = {};
  const ctx = { window, console: { log() {} }, navigator: { globalPrivacyControl: gpc }, location: { search: '' }, Date,
    document: { cookie, createElement: () => ({}), head: { appendChild: (el) => appended.push(el.src) } } };
  vm.runInNewContext(src.replace(/const isProd = (true|false);/, `const isProd = ${prod};`), ctx);
  for (const c of calls) window.pfGA(c);
  const dl = (window.dataLayer || []).map((a) => Array.from(a));
  const state = {};
  for (const a of dl) if (a[0] === 'consent') for (const [k, v] of Object.entries(a[2])) if (a[1] === 'update' || !(k in state)) state[k] = v;
  return { ga: appended.filter((s) => /googletagmanager\.com\/gtag\/js/.test(s || '')).length, window, dl, state };
}

export const consent = {
  name: 'consent',
  async run({ check }) {
    const f = join(ROOT, 'dist', 'index.html');
    const html = existsSync(f) ? readFileSync(f, 'utf8') : '';
    const src = loaderSource(html);
    check('built dist/index.html has the GA4 switch', !!src);
    if (!src) return;
    check('no choice reported: GA does not load', visit(src, []).ga === 0);
    check('Reject: GA does not load', visit(src, [false]).ga === 0);
    const acc = visit(src, [true]);
    check('Accept: GA loads once', acc.ga === 1);
    check('Accept reported twice still loads GA once', visit(src, [true, true]).ga === 1);
    check('after Accept: analytics granted, all ad signals denied', acc.state.analytics_storage === 'granted' && ['ad_storage', 'ad_user_data', 'ad_personalization'].every((k) => acc.state[k] === 'denied'));
    const conf = acc.dl.find((a) => a[0] === 'config');
    check('consent default comes before config; Google signals and ad personalization off', acc.dl.findIndex((a) => a[0] === 'consent') < acc.dl.indexOf(conf) && conf[2].allow_google_signals === false && conf[2].allow_ad_personalization_signals === false);
    const wd = visit(src, [true, false]);
    check('withdrawal: GA switched off and analytics denied', wd.window[ID] === true && wd.state.analytics_storage === 'denied');
    const re = visit(src, [true, false, true]);
    check('Accept again after withdrawal: on again, tag loaded once, ads still denied', re.ga === 1 && re.window[ID] === false && re.state.analytics_storage === 'granted' && re.state.ad_storage === 'denied');
    check('Global Privacy Control: GA never loads, even after Accept', visit(src, [true], { gpc: true }).ga === 0);
    check('preview build: GA never loads, even after Accept', visit(src, [true], { prod: false }).ga === 0);
    check('own-visit marker: GA never loads', visit(src, [true], { cookie: 'pf_internal=1' }).ga === 0);
    check('the page loads the consent box from our own host', /<script type="module" src="\/_astro\/[^"]+\.js">/.test(html));
    check('the footer has the Cookie settings button', /<button[^>]*data-cc="show-preferencesModal"[^>]*>\s*Cookie settings/.test(html));
    check('nothing from Termly is loaded', !/termly\.io/.test(html));
    const t = TEXT.consentModal;
    check('box text: Accept, Reject and settings buttons, names Google, links the privacy policy', !!(t.acceptAllBtn && t.acceptNecessaryBtn && t.showPreferencesBtn) && /Google Analytics/.test(t.description) && /href="\/privacy\/"/.test(t.description));
  },
};
