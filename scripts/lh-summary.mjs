// Prints a short summary of each Lighthouse run (LCP time, the LCP element, main-thread time, requests)
// so a failing speed test can be diagnosed from the job log alone. Read-only; never fails the job.
import { readdirSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = '.lighthouseci';
let files = [];
try { files = readdirSync(dir).filter((f) => /^lhr-.*\.json$/.test(f)); } catch { /* no reports */ }
const lines = [];
for (const f of files) {
  try {
    const r = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const a = r.audits;
    const lcp = Math.round(a['largest-contentful-paint']?.numericValue ?? NaN);
    const items = a['lcp-breakdown-insight']?.details?.items ?? [];
    const parts = (items[0]?.items ?? []).map((x) => `${x.subpart}=${Math.round(x.duration)}`).join(' ');
    const node = items.find((i) => i.type === 'node');
    const el = node ? `${node.selector} "${(node.nodeLabel || '').slice(0, 60)}" ${node.boundingRect?.width}x${node.boundingRect?.height}` : 'n/a';
    const mt = (a['mainthread-work-breakdown']?.details?.items ?? []).map((i) => `${i.group}=${Math.round(i.duration)}`).join(' ');
    const reqs = (a['network-requests']?.details?.items ?? [])
      .map((i) => `${i.url.replace(/^https?:\/\/localhost:\d+/, '').slice(0, 70)} ${i.transferSize}B ${i.priority} ${Math.round(i.networkRequestTime ?? 0)}-${Math.round(i.networkEndTime ?? 0)}ms`);
    lines.push(`${r.finalDisplayedUrl.replace(/^https?:\/\/localhost:\d+/, '')} LCP=${lcp}ms bench=${r.environment?.benchmarkIndex} | ${parts}`);
    lines.push(`  element: ${el}`);
    lines.push(`  main thread: ${mt}`);
    for (const q of reqs) lines.push(`  req: ${q}`);
  } catch (e) { lines.push(`${f}: unreadable (${e.message})`); }
}
const out = lines.join('\n') || 'No Lighthouse reports found.';
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + out + '\n```\n');
