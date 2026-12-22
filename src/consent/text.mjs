// Every word a reader sees in the consent box. This is Oded's text (cookie wording is his): change it only with his OK,
// quoted in the pull request. Base = the example wording published with the open-source tool (vanilla-cookieconsent
// v3.3.1, demo/solid), cut to what this site really does: no ads, no marketing category.
// When the PURPOSE or the cookies change (not a typo), raise `revision` in box.mjs: every reader is then asked again.
export const TEXT = {
  consentModal: {
    title: 'Your privacy choices',
    description: 'We use a cookie to remember your choice here. With your consent, we also use Google Analytics cookies to measure traffic. You can change your choice at any time from “Cookie settings” at the bottom of the page. <a href="/privacy/">Privacy policy</a>',
    acceptAllBtn: 'Accept all',
    acceptNecessaryBtn: 'Reject all',
    showPreferencesBtn: 'Cookie settings',
  },
  preferencesModal: {
    title: 'Cookie settings',
    acceptAllBtn: 'Accept all',
    acceptNecessaryBtn: 'Reject all',
    savePreferencesBtn: 'Save my choice',
    closeIconLabel: 'Close',
    sections: [
      { description: 'Cookies are small text files stored on your device. Choose below which ones you allow.' },
      {
        title: 'Strictly necessary',
        description: 'Needed to remember your cookie choice. It does not track you.',
        linkedCategory: 'necessary',
        cookieTable: {
          caption: 'Strictly necessary cookies',
          headers: { name: 'Cookie', duration: 'Duration', purpose: 'Purpose' },
          body: [{ name: 'cc_cookie', duration: '6 months', purpose: 'Stores your cookie choice.' }],
        },
      },
      {
        title: 'Analytics',
        description: 'Help us understand how visitors use the site, for example which pages are visited most, so we can improve it. Set by Google Analytics; the data goes to Google.',
        linkedCategory: 'analytics',
        cookieTable: {
          caption: 'Analytics cookies',
          headers: { name: 'Cookie', duration: 'Duration', purpose: 'Purpose' },
          body: [
            { name: '_ga', duration: '2 years', purpose: 'Distinguishes visitors.' },
            { name: '_ga_LPM33092X4', duration: '2 years', purpose: 'Keeps the state of a visit.' },
          ],
        },
      },
      { title: 'More information', description: 'For questions about cookies and your choices, read our <a href="/privacy/">privacy policy</a> or <a href="/contact/">contact us</a>.' },
    ],
  },
};
