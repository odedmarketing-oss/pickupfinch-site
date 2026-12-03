// Drops CSS rules a page cannot use from that page's inline <style> blocks (Plan LATEST 213k).
// Why: every page inlines the whole stylesheet (one HTML request, no render-blocking CSS file). After the UX4 work the
// stylesheet tripled, and the home page failed the Core Web Vitals lab check on LCP. Each page now carries only the
// rules whose classes and ids occur on it.
// Conservative by design: a rule is dropped only when one of its required class or id names is absent from the page's
// HTML outside the <style> blocks (markup AND inline scripts, so a class a script adds later counts as present).
// Names inside :not(), :is() and :where() are never used as a reason to drop. @font-face, @keyframes and anything
// this parser does not understand are kept as they are.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// split "a{..} @media x{ b{..} }" into top-level blocks, respecting nesting, strings and comments
function blocks(css) {
  const out = []; let i = 0, start = 0, depth = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 2; continue; }
    if (c === '"' || c === "'") { i++; while (i < css.length && css[i] !== c) { if (css[i] === '\\') i++; i++; } i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { out.push(css.slice(start, i + 1)); start = i + 1; } }
    else if (c === ';' && depth === 0) { out.push(css.slice(start, i + 1)); start = i + 1; }
    i++;
  }
  if (css.slice(start).trim()) out.push(css.slice(start));
  return out;
}
// split a selector list on top-level commas
function selectors(list) {
  const out = []; let depth = 0, cur = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
// remove the argument of :not(), :is(), :where() and every [attr] so their contents are never "required"
function strip(sel) {
  let out = '', i = 0;
  while (i < sel.length) {
    const m = /^:(not|is|where)\(/.exec(sel.slice(i));
    if (m || sel[i] === '[') {
      const open = m ? '(' : '[', close = m ? ')' : ']';
      let j = i + (m ? m[0].length : 1), depth = 1;
      while (j < sel.length && depth) { if (sel[j] === open) depth++; if (sel[j] === close) depth--; j++; }
      i = j; continue;
    }
    out += sel[i++];
  }
  return out;
}
function prune(css, has) {
  let kept = '';
  for (const b of blocks(css)) {
    const brace = b.indexOf('{');
    if (brace < 0) { kept += b; continue; }
    const head = b.slice(0, brace).replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (head.startsWith('@')) {
      if (/^@(media|supports|layer|container)\b/.test(head)) {
        const inner = prune(b.slice(brace + 1, b.lastIndexOf('}')), has);
        if (inner.trim()) kept += `${b.slice(0, brace + 1)}${inner}}`;
      } else kept += b; // @font-face, @keyframes, @page...
      continue;
    }
    const live = selectors(head).filter((s) => {
      const names = strip(s).match(/[.#]-?[A-Za-z_][\w-]*/g) || [];
      return names.every((n) => has(n.slice(1)));
    });
    if (live.length) kept += `${live.join(',')}${b.slice(brace)}`;
  }
  return kept;
}
function walk(dir, out = []) {
  for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else if (p.endsWith('.html')) out.push(p); }
  return out;
}
export function pruneDist(dist = 'dist') {
  let before = 0, after = 0, n = 0;
  for (const file of walk(dist)) {
    const html = readFileSync(file, 'utf8');
    const rest = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, ' ');
    const words = new Set(rest.match(/[A-Za-z_][\w-]*/g) || []);
    const has = (name) => words.has(name);
    const next = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g, (m, a, css, z) => { before += css.length; const p = prune(css, has); after += p.length; return a + p + z; });
    if (next !== html) { writeFileSync(file, next); n++; }
  }
  console.log(`prune-css: ${n} pages, inline CSS ${before} -> ${after} bytes`);
}
if (import.meta.url === `file://${process.argv[1]}`) pruneDist(process.argv[2] || 'dist');
