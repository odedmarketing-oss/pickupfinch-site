// The site's own consent box (Oded's B, 2026-12-22, Plan 213ip-128): replaces Termly's box. Open-source tool
// vanilla-cookieconsent (MIT), served from our own host, no account, no visitor limit, no third-party request.
// Fail-closed: Google Analytics starts only through window.pfGA (Base.astro), and pfGA(true) is called only here, only
// from the tool's own consent callbacks, only with a saved visitor choice that includes 'analytics'. If this file does not
// load, GA4 never loads (data loss, never a consent breach).
//   - opt-in: nothing is ticked beforehand; closing the settings window without saving is not a choice
//   - a choice is kept 182 days, then the reader is asked again; raise `revision` to ask everyone again sooner
//   - refusing or withdrawing deletes the Google Analytics cookies
//   - Global Privacy Control: the box does not open by itself and GA4 never loads
//   - bots (user agent, or an automated browser) get no box; the site's own checks switch that flag off to see it
import * as CookieConsent from 'vanilla-cookieconsent';
import base from 'vanilla-cookieconsent/dist/css-components/base.css?inline';
import light from 'vanilla-cookieconsent/dist/css-components/light-scheme.css?inline';
import modal from 'vanilla-cookieconsent/dist/css-components/consent-modal.css?inline';
import prefs from 'vanilla-cookieconsent/dist/css-components/preferences-modal.css?inline';
import own from './box.css?inline';
import { TEXT } from './text.mjs';

// The styles travel inside this script, not in the page: the page's own CSS stays small and nothing blocks the first paint.
const style = document.createElement('style');
style.textContent = light + base + modal + prefs + own;
document.head.appendChild(style);

try { localStorage.removeItem('TERMLY_API_CACHE'); } catch (e) { /* storage blocked: nothing to clean */ }

const apply = ({ cookie }) => {
  const on = Boolean(cookie && cookie.consentId && Array.isArray(cookie.categories) && cookie.categories.includes('analytics'));
  if (typeof window.pfGA === 'function') window.pfGA(on);
};

CookieConsent.run({
  revision: 1,
  respectGpc: true,
  cookie: { name: 'cc_cookie', expiresAfterDays: 182, sameSite: 'Lax' },
  guiOptions: {
    consentModal: { layout: 'box wide', position: 'bottom left', equalWeightButtons: true },
    preferencesModal: { layout: 'box', equalWeightButtons: true },
  },
  categories: {
    necessary: { enabled: true, readOnly: true },
    analytics: { autoClear: { cookies: [{ name: /^_ga/ }] } },
  },
  onConsent: apply, // a new choice, and every later page view while the choice is valid
  onChange: apply, // a changed choice
  language: { default: 'en', translations: { en: TEXT } },
});
