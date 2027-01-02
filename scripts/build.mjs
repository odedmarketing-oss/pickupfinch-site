// Fail-safe build wrapper. A build is "production" only when explicitly marked, or when Cloudflare
// Workers Builds reports the main branch. Everything else (previews, local) is noindex.
import { spawnSync } from 'node:child_process';
import { pruneDist } from './prune-css.mjs';
import { addLastmod } from './sitemap-lastmod.mjs';

if (!process.env.PUBLIC_ENV && process.env.WORKERS_CI === '1' && process.env.WORKERS_CI_BRANCH === 'main') {
  process.env.PUBLIC_ENV = 'production';
}
console.log(`build mode: ${process.env.PUBLIC_ENV === 'production' ? 'production (indexable)' : 'preview (noindex)'}`);
const r = spawnSync('npx', ['astro', 'build'], { stdio: 'inherit', env: process.env });
if (r.status !== 0) process.exit(r.status ?? 1);
// each page keeps only the CSS rules it can use (smaller HTML, faster first paint; see scripts/prune-css.mjs)
pruneDist('dist');
// the sitemap's <lastmod> = the date each page shows (scripts/sitemap-lastmod.mjs)
console.log(`sitemap lastmod: ${addLastmod('dist')} pages dated`);
process.exit(0);
