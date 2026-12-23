// Shared by the browser scans: where the consent box is, and how to see it. The box hides itself from automated browsers
// (navigator.webdriver), so a scan that wants to see it switches that flag off before the page loads.
export const BOX = '#cc-main .cm';
export const REJECT = '#cc-main .cm [data-role="necessary"]';
export const ACCEPT = '#cc-main .cm [data-role="all"]';
export const SETTINGS = '#cc-main .cm [data-role="show"]';
export const showBox = (ctx) => ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }); });
