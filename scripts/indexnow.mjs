// IndexNow ping (Foundation 1.29, decision D76). Tells Bing and other IndexNow engines which live URLs changed.
// The key is public by design (it must be served at https://pickupfinch.com/<key>.txt); it is not a secret.
// Usage:
//   node scripts/indexnow.mjs --changed "src/pages/a.astro data/x.json" [--dist dist] [--dry]
//   node scripts/indexnow.mjs --compare <before-dist> [--dist dist] [--dry]
//   node scripts/indexnow.mjs --all [--dist dist] [--dry]
// Rules: only URLs listed in the built sitemap are sent. --compare (preferred, Plan 213ip-49): send only pages whose
// built HTML differs from the previous commit's build (new pages included), so a data or layout merge no longer
// resends every unchanged URL (IndexNow asks for changed URLs). --changed (fallback when the previous build is
// missing): template, data or layout changes send every sitemap URL; test, script and workflow changes send nothing.
// Never runs on pull requests (workflow runs on main only).
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from './lib/site.mjs';

export const KEY = '995f45854b73e5e56c3301d6ddda944e';
export const HOST = 'pickupfinch.com';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

export function sitemapUrls(dist) {
  const f = join(dist, 'sitemap-0.xml');
  if (!existsSync(f)) throw new Error(`${f} missing: run the production build first`);
  return [...readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

// Map changed repo files to live URLs. Returns a sorted, de-duplicated list limited to sitemap URLs.
export function urlsFor(changed, all) {
  const site = `https://${HOST}`;
  const out = new Set();
  let everything = false;
  for (const raw of changed) {
    const f = raw.trim();
    if (!f) continue;
    let m;
    if ((m = f.match(/^src\/pages\/(.+)\.astro$/))) {
      const slug = m[1].replace(/(^|\/)index$/, '');
      if (slug === '404') continue;
      out.add(slug ? `${site}/${slug}/` : `${site}/`);
    } else if (/^src\/legal\//.test(f)) {
      out.add(`${site}/privacy/`);
    } else if (/^(src\/(layouts|lib|components)\/|data\/|astro\.config\.mjs$)/.test(f)) {
      everything = true;
    }
  }
  const list = everything ? all : [...out].filter((u) => all.includes(u));
  return [...new Set(list)].sort();
}

// Built file for a sitemap URL: / -> index.html, /a/b/ -> a/b/index.html.
export function fileFor(url) {
  const path = new URL(url).pathname.replace(/^\/+|\/+$/g, '');
  return path ? join(path, 'index.html') : 'index.html';
}

// URLs whose built HTML changed. read(dir, file) returns the file text or null when missing.
export function changedPages(all, read, dist, before) {
  return all.filter((u) => {
    const now = read(dist, fileFor(u));
    const old = read(before, fileFor(u));
    return now === null || old === null || now !== old;
  }).sort();
}

const readFile = (dir, f) => { const p = join(dir, f); return existsSync(p) ? readFileSync(p, 'utf8') : null; };

async function main() {
  const args = parseArgs(process.argv.slice(2), { dist: 'dist', changed: '', compare: '' });
  const all = sitemapUrls(args.dist);
  let urls;
  if (args.all) urls = all;
  else if (args.compare && existsSync(join(String(args.compare), 'sitemap-0.xml'))) {
    urls = changedPages(all, readFile, args.dist, String(args.compare));
    console.log(`IndexNow: compared with the previous build in ${args.compare}`);
  } else {
    if (args.compare) console.log(`IndexNow: previous build ${args.compare} missing, fallback to changed files`);
    urls = urlsFor(String(args.changed).split(/\s+/), all);
  }
  if (!urls.length) { console.log('IndexNow: no live page changed, nothing sent.'); return; }
  const body = { host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urls };
  console.log(`IndexNow: ${urls.length} URL(s)\n` + urls.map((u) => ' - ' + u).join('\n'));
  if (args.dry) { console.log('dry run: not sent'); return; }
  const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
  console.log(`IndexNow answered HTTP ${res.status}`);
  // 200 OK and 202 Accepted are success; anything else fails the job so the run shows red.
  if (res.status !== 200 && res.status !== 202) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
