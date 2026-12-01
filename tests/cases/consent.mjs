// Consent loader in src/layouts/Base.astro (decision C1, basic consent mode). Runs the inline script from the built
// dist/index.html in a sandbox with a fake browser, so the real shipped code is what is tested. Needs a prior build.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT } from '../lib.mjs';

function loaderSource() {
  const f = join(ROOT, 'dist', 'index.html');
  if (!existsSync(f)) return null;
  const html = readFileSync(f, 'utf8');
  const m = html.match(/<script>(\(function\(\)\{const GA4_ID[\s\S]*?)<\/script>/);
  return m ? m[1] : null;
}

// Simulate one page view. termly: { events: [...payloads fired after load], state: getConsentState() result }.
function visit(src, { prod = true, gpc = false, stored = null, events = [], state = { analytics: true }, termlyInitGrant = false, lateGrant = false, initAfter = false } = {}) {
  const appended = [];
  const timers = [];
  const handlers = {};
  const storage = stored ? { TERMLY_API_CACHE: JSON.stringify({ TERMLY_COOKIE_CONSENT: { value: stored } }) } : {};
  const window = {};
  const ctx = {
    window, console: { log() {} },
    navigator: { globalPrivacyControl: gpc },
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null) },
    document: { createElement: () => ({}), head: { appendChild: (el) => appended.push(el.src) } },
    Date,
    setTimeout: (fn) => { timers.push(fn); },
  };
  window.Termly = { getConsentState: () => state, on: (name, fn) => { handlers[name] = fn; } };
  const code = src.replace(/const isProd = (true|false);/, `const isProd = ${prod};`);
  vm.runInNewContext(code, ctx);
  // Termly pushes its own consent commands to dataLayer, granting the ad signals on Accept (seen live). The order
  // relative to its callbacks is not documented: by default the grant comes before the callback; lateGrant pushes
  // it right after the callback, in the same script task.
  const termlyGrant = () => {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(['consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted' }]);
  };
  window.pfTermlyLoaded();
  if (stored && stored.analytics && termlyInitGrant) { termlyGrant(); handlers.initialized && handlers.initialized({}); }
  for (const e of events) {
    const grants = e.uuid && e.consentState && e.consentState.analytics;
    if (grants && !lateGrant) termlyGrant();
    handlers.consent && handlers.consent(e);
    if (grants && lateGrant) termlyGrant();
    while (timers.length) timers.shift()();
  }
  if (initAfter && handlers.initialized) handlers.initialized({});
  while (timers.length) timers.shift()();
  return { gaScripts: appended.filter((s) => /googletagmanager\.com\/gtag\/js/.test(s || '')).length, window, consentState: consentFold(window.dataLayer), config: configOf(window.dataLayer) };
}

// Final Google consent state from dataLayer: 'default' sets keys not set yet, 'update' overrides.
function consentFold(dl = []) {
  const st = {};
  for (const raw of dl) {
    const a = Array.from(raw);
    if (a[0] !== 'consent') continue;
    for (const [k, v] of Object.entries(a[2] || {})) if (a[1] === 'update' || !(k in st)) st[k] = v;
  }
  return st;
}
function configOf(dl = []) {
  const c = Array.from(dl).map((r) => Array.from(r)).find((a) => a[0] === 'config');
  return c ? c[2] || {} : null;
}

const NO_CHOICE = { categories: ['essential'], consentState: null, cookies: [], uuid: null };
const ACCEPT = { categories: ['analytics', 'essential'], consentState: { analytics: true, essential: true }, uuid: 'u1' };
const DECLINE = { categories: ['essential'], consentState: { analytics: false, essential: true }, uuid: 'u1' };

export const consent = {
  name: 'consent',
  async run({ check }) {
    const src = loaderSource();
    check('built dist/index.html has the consent loader', !!src);
    if (!src) return;
    check('CMP disabled (state all true, no events): GA does not load', visit(src, { state: { analytics: true } }).gaScripts === 0);
    check('new visitor before a choice: GA does not load', visit(src, { events: [NO_CHOICE], state: { analytics: false } }).gaScripts === 0);
    check('Accept in the banner: GA loads once', visit(src, { events: [NO_CHOICE, ACCEPT] }).gaScripts === 1);
    check('Decline: GA does not load', visit(src, { events: [NO_CHOICE, DECLINE] }).gaScripts === 0);
    check('return visit with stored Accept: GA loads', visit(src, { stored: { visitor_id: 'u1', analytics: true } }).gaScripts === 1);
    check('return visit with stored Decline: GA does not load', visit(src, { stored: { visitor_id: 'u1', analytics: false } }).gaScripts === 0);
    check('stored record without visitor_id is ignored', visit(src, { stored: { analytics: true } }).gaScripts === 0);
    check('Global Privacy Control: GA never loads, even after Accept', visit(src, { gpc: true, events: [ACCEPT] }).gaScripts === 0);
    check('preview build: GA never loads, even after Accept', visit(src, { prod: false, events: [ACCEPT] }).gaScripts === 0);
    const w = visit(src, { events: [ACCEPT, DECLINE] }).window;
    check('withdrawal after Accept sets ga-disable', w['ga-disable-G-LPM33092X4'] === true);
    check('Accept twice still loads GA only once', visit(src, { events: [ACCEPT, ACCEPT] }).gaScripts === 1);
    const acc = visit(src, { events: [NO_CHOICE, ACCEPT] });
    check('after Accept, Termly\'s ad grants are overridden: ad_storage denied', acc.consentState.ad_storage === 'denied');
    check('after Accept: ad_user_data and ad_personalization denied', acc.consentState.ad_user_data === 'denied' && acc.consentState.ad_personalization === 'denied');
    check('after Accept: analytics_storage granted', acc.consentState.analytics_storage === 'granted');
    check('GA4 config turns off Google signals and ad personalization', acc.config && acc.config.allow_google_signals === false && acc.config.allow_ad_personalization_signals === false);
    const ret = visit(src, { stored: { visitor_id: 'u1', analytics: true }, termlyInitGrant: true });
    check('return visit: Termly re-grant at init is overridden (ad_storage, ad_user_data, ad_personalization denied; analytics_storage granted)', ret.gaScripts === 1 && ret.consentState.ad_storage === 'denied' && ret.consentState.ad_user_data === 'denied' && ret.consentState.ad_personalization === 'denied' && ret.consentState.analytics_storage === 'granted');
    const late = visit(src, { events: [NO_CHOICE, ACCEPT], lateGrant: true });
    check('Termly grant pushed right after its consent callback is still overridden (all three ad signals denied)', late.gaScripts === 1 && late.consentState.ad_storage === 'denied' && late.consentState.ad_user_data === 'denied' && late.consentState.ad_personalization === 'denied' && late.consentState.analytics_storage === 'granted');
    const rep = visit(src, { events: [ACCEPT, ACCEPT], lateGrant: true });
    check('repeat Accept with a late Termly grant: ad signals denied, GA loaded once', rep.gaScripts === 1 && rep.consentState.ad_storage === 'denied' && rep.consentState.ad_user_data === 'denied' && rep.consentState.ad_personalization === 'denied');
    const ad = visit(src, { events: [ACCEPT, DECLINE], initAfter: true });
    check('Accept, then Decline, then Termly "initialized": analytics_storage stays denied', ad.consentState.analytics_storage === 'denied' && ad.window['ga-disable-G-LPM33092X4'] === true);
    check('ad signals are denied before GA4 config runs', (() => { const dl = acc.window.dataLayer.map(a => Array.from(a)); const ci = dl.findIndex(a => a[0] === 'config'); return ci > 0 && dl.slice(0, ci).some(a => a[0] === 'consent' && a[1] === 'update' && a[2].ad_storage === 'denied' && a[2].ad_user_data === 'denied' && a[2].ad_personalization === 'denied'); })());
  },
};
