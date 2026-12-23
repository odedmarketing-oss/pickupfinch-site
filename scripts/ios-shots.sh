#!/bin/bash
# iPhone screenshots in the iOS Simulator's own Safari (Plan LATEST 199c, decision A+). Runs on GitHub's macOS runner.
# It only looks: no pass/fail. A person reads the screenshots (artifact "ios-safari-screenshots").
# Two sets (Oded, 2026-12-04: the consent banner covered every page in the first run):
#   ios-shots/pages/        every page WITHOUT the consent banner, so the page itself can be judged
#   ios-shots/first-visit/  the home page and one comparison page exactly as a first-time visitor gets them, banner on
# The banner-free set is served from a throw-away copy of dist/ with the consent box's script tag taken out. That copy is
# never deployed; the built site in dist/ is not touched.
# Needs dist/ to exist. Usage: bash scripts/ios-shots.sh
set -u
OUT="ios-shots"; PORT=4173; PORT_CLEAN=4174
mkdir -p "$OUT/pages" "$OUT/first-visit"
rm -rf .dist-nobanner && cp -R dist .dist-nobanner
node -e '
  const fs = require("fs"), path = require("path"); let n = 0;
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".html")) { const s = fs.readFileSync(p, "utf8"); const t = s.replace(/<script type="module" src="\/_astro\/[^"]*"><\/script>/g, ""); if (t !== s) { fs.writeFileSync(p, t); n++; } } } })(".dist-nobanner");
  console.log("consent script removed from " + n + " pages of the test copy"); if (!n) process.exit(1);'
node scripts/lib/static-server.mjs dist "$PORT" &
SERVER=$!
node scripts/lib/static-server.mjs .dist-nobanner "$PORT_CLEAN" &
SERVER2=$!
trap 'kill $SERVER $SERVER2 2>/dev/null' EXIT

# newest available iPhone simulator
UDID=$(xcrun simctl list devices available -j | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const d = JSON.parse(s).devices; const out = [];
    for (const [rt, list] of Object.entries(d)) { if (!/iOS/.test(rt)) continue; for (const x of list) if (/^iPhone/.test(x.name)) out.push([rt, x.name, x.udid]); }
    out.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0));
    const pick = out.find((x) => /^iPhone \d+$/.test(x[1])) || out[0];
    if (!pick) process.exit(1);
    console.error("simulator: " + pick[1] + " (" + pick[0].split(".").pop() + ")"); console.log(pick[2]);
  });')
if [ -z "$UDID" ]; then echo "no iPhone simulator on this runner"; exit 1; fi
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b

# Opening a URL can time out while the simulator's Safari is still starting (seen on the second run: the first three
# pages failed with error 60). Retry until the simulator accepts it, and warm Safari up once before the first shot.
open_url() {
  for TRY in 1 2 3 4 5 6; do
    if xcrun simctl openurl "$UDID" "$1"; then return 0; fi
    echo "openurl failed (try $TRY), waiting"; sleep 10
  done
  echo "GAVE UP opening $1"; return 1
}
open_url "http://localhost:$PORT_CLEAN/about/"; sleep 30
FAILED=0
FIRST=1
for P in / /best-small-business-answering-service/ /plumbing-answering-service/ /hvac-answering-service/ /property-management-answering-service/ /dental-answering-service/ /legal-intake-service/ /best-ai-receptionist/ /ai-receptionist-vs-human-receptionist/ /virtual-receptionist-cost/; do
  NAME=$(echo "$P" | sed 's#^/$#home#; s#^/##; s#/$##')
  if ! open_url "http://localhost:$PORT_CLEAN$P"; then FAILED=$((FAILED + 1)); continue; fi
  sleep 12
  xcrun simctl io "$UDID" screenshot "$OUT/pages/$NAME.png" && echo "saved pages/$NAME.png"
done
for P in / /plumbing-answering-service/; do
  NAME=$(echo "$P" | sed 's#^/$#home#; s#^/##; s#/$##')
  if ! open_url "http://localhost:$PORT$P"; then FAILED=$((FAILED + 1)); continue; fi
  sleep 15
  xcrun simctl io "$UDID" screenshot "$OUT/first-visit/$NAME.png" && echo "saved first-visit/$NAME.png"
done
ls -la "$OUT/pages" "$OUT/first-visit"
COUNT=$(ls "$OUT/pages" | wc -l | tr -d ' ')
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "### iPhone Simulator Safari: $COUNT page screenshots without the consent banner, plus 2 first-visit screenshots with it (artifact ios-safari-screenshots). Look only; no pass/fail." >> "$GITHUB_STEP_SUMMARY"
[ "$FAILED" -gt 0 ] && echo "$FAILED page(s) could not be opened in the simulator"
[ "$COUNT" -gt 0 ] && [ "$FAILED" -eq 0 ]
