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
function visit(src, { prod = true, gpc = false, stored = null, events = [], state = { analytics: true } } = {}) {
  const appended = [];
  const handlers = {};
  const storage = stored ? { TERMLY_API_CACHE: JSON.stringify({ TERMLY_COOKIE_CONSENT: { value: stored } }) } : {};
  const window = {};
  const ctx = {
    window, console: { log() {} },
    navigator: { globalPrivacyControl: gpc },
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null) },
    document: { createElement: () => ({}), head: { appendChild: (el) => appended.push(el.src) } },
    Date,
  };
  window.Termly = { getConsentState: () => state, on: (name, fn) => { handlers[name] = fn; } };
  const code = src.replace(/const isProd = (true|false);/, `const isProd = ${prod};`);
  vm.runInNewContext(code, ctx);
  window.pfTermlyLoaded();
  for (const e of events) handlers.consent && handlers.consent(e);
  return { gaScripts: appended.filter((s) => /googletagmanager\.com\/gtag\/js/.test(s || '')).length, window };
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
  },
};
