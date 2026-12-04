#!/bin/bash
# iPhone screenshots in the iOS Simulator's own Safari (Plan LATEST 199c, decision A+). Runs on GitHub's macOS runner.
# It only looks: no pass/fail. A person reads the screenshots (artifact "ios-safari-screenshots").
# Needs dist/ to exist. Usage: bash scripts/ios-shots.sh
set -u
OUT="ios-shots"; PORT=4173
mkdir -p "$OUT"
node scripts/lib/static-server.mjs dist "$PORT" &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT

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

FIRST=1
for P in / /best-small-business-answering-service/ /plumbing-answering-service/ /hvac-answering-service/ /property-management-answering-service/ /dental-answering-service/ /legal-intake-service/ /best-ai-receptionist/ /ai-receptionist-vs-human-receptionist/ /virtual-receptionist-cost/; do
  NAME=$(echo "$P" | sed 's#^/$#home#; s#^/##; s#/$##')
  xcrun simctl openurl "$UDID" "http://localhost:$PORT$P"
  if [ $FIRST = 1 ]; then sleep 35; FIRST=0; else sleep 12; fi   # the first launch of Safari is slow
  xcrun simctl io "$UDID" screenshot "$OUT/$NAME.png" && echo "saved $NAME.png"
done
ls -la "$OUT"
COUNT=$(ls "$OUT" | wc -l | tr -d ' ')
[ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "### iPhone Simulator Safari: $COUNT screenshots saved (artifact ios-safari-screenshots). Look only; no pass/fail." >> "$GITHUB_STEP_SUMMARY"
[ "$COUNT" -gt 0 ]
