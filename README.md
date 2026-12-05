# pickupfinch-site

Public site code for pickupfinch.com (Astro, static, Cloudflare Workers). Operations live in the private pickupfinch-ops repo.

## Checks

| Command | What it does | Blocks merge? |
|---|---|---|
| `npm run ci` | build + `check-dist` (page rules, affiliate rules, JSON-LD schema) + `check-duplicates` (warn-only) + self-test | Yes (required check `build-and-check`) |
| `npm test` | proves every rule fails a bad page and passes a good one (fixtures live in `tests/`, never in the build) | Inside `npm run ci` |
| `npm run check:links` | external link check: workflow `Lab checks`, weekly + on pull requests | No |
| Lighthouse CI (`lighthouserc.json`) | Core Web Vitals lab test, workflow `Lab checks` | No |

Markers a page template can use (all optional, none change what readers see):

- `data-disclosure`: the affiliate disclosure element; must come before the first affiliate link.
- `data-track="tested"`: marks a block where "we tested" phrases are allowed (tested track only).
- `data-page-type="list"`: marks a list/comparison page; Product/Review JSON-LD is then a failure.
- `data-boilerplate`: on template parts repeated across pages (method box, disclosure); ignored by the near-duplicate score.
- `data-vendor="Name"`: on each vendor in a table; pages with an identical vendor set get a warning.
- `data-dup-exempt`: skips a page in the near-duplicate score (trust and legal pages).

Affiliate link hosts live in `data/affiliate-hosts.json`. Add a host in the same PR that adds its first link.

## Picker and service cards

`src/components/Finder.astro` renders the call-volume picker and the service cards on every comparison page. A page hands it one card per service, built from its own data, through `finishCards()` in `src/lib/finder.mjs`.

- Works without JavaScript (radio buttons, checkboxes and CSS `:has()`).
- "Other" call number: priced in the reader's browser by the calculator's function (`src/lib/billmath.mjs`), whose source is copied into the page. `finishCards()` prices every card both ways at the fixed volumes and fails the build on any difference; `npm test` (case `finder`) cross-checks more call numbers.
- Home page tiles show each page's lowest estimate (`src/lib/tilefrom.mjs`); each page calls `checkTile()` so the home page can never show a figure the page does not.
- Cards carry no ratings, logos or vendor marketing text. Facts on a card repeat cells of the page's own tables.

## Browser checks

Workflow `Browser checks` (`.github/workflows/browsers.yml`) runs on every pull request, weekly, and on any branch named `browser-check/<anything>`. It opens every built page in Chromium, WebKit (Safari's engine) and Firefox on macOS and Windows at phone, tablet and desktop sizes (`scripts/browser-check.mjs`: page loads, no sideways scroll, cut tables show the scroll cue, Termly is the first external script, nothing is requested from Google before a consent choice, the picker works, unknown URLs answer 404). Screenshots are saved as artifacts. A separate job saves iPhone screenshots from the iOS Simulator's own Safari; it never fails the run. Not a required check yet.

Local run: `npm run build && npm i --no-save playwright && npx playwright install chromium && node scripts/browser-check.mjs`.
