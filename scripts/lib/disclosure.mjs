// Per-card disclosure rule (Plan 213gt-6, T22). For each affiliate link, the nearest enclosing "card or section"
// element must itself carry a data-disclosure attribute or contain a data-disclosure element above the link.
// A card or section is: <article>, <section>, <li>, <details>, <tr>, or any element with data-card or a class
// word "card". A link outside every such element falls back to the page-level rule (a disclosure above it).
// Invisible: it reads markup only, never wording, placement or look (those wait for the T13 discussion).
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const SCOPE_TAGS = new Set(['article', 'section', 'li', 'details', 'tr']);
const isScope = (tag, attrs) => SCOPE_TAGS.has(tag) || /\sdata-card(\s|=|$)/.test(attrs) || /\sclass="[^"]*\bcard\b[^"]*"/.test(attrs);

// Returns problems: [{ href, reason }] for affiliate links (as judged by isAff(href)) with no disclosure in their scope.
export function disclosureProblems(html, isAff) {
  const body = html.replace(/<!--[\s\S]*?-->/g, (c) => ' '.repeat(c.length)).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, (c) => ' '.repeat(c.length));
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s[^>]*?)?)(\/?)>/g;
  const stack = []; // { tag, scope, disclosed }
  const problems = [];
  let pageDisclosed = false;
  let m;
  while ((m = re.exec(body))) {
    const [, close, rawTag, attrs, selfClose] = m;
    const tag = rawTag.toLowerCase();
    if (close) {
      for (let i = stack.length - 1; i >= 0; i--) if (stack[i].tag === tag) { stack.length = i; break; }
      continue;
    }
    const a = ' ' + attrs;
    const hasDisc = /\sdata-disclosure(\s|=|$)/.test(a);
    if (hasDisc) { pageDisclosed = true; for (const s of stack) if (s.scope) s.disclosed = true; }
    if (!VOID.has(tag) && !selfClose) {
      const scope = isScope(tag, a);
      stack.push({ tag, scope, disclosed: hasDisc });
    }
    if (tag === 'a') {
      const href = (a.match(/\shref="(https?:\/\/[^"]+)"/) || [])[1];
      if (href && isAff(href)) {
        const scopes = stack.filter((s) => s.scope && s.tag !== 'a');
        const nearest = scopes[scopes.length - 1];
        if (nearest) { if (!nearest.disclosed) problems.push({ href, reason: `no data-disclosure in its <${nearest.tag}> card or section above the affiliate link` }); }
        else if (!pageDisclosed) problems.push({ href, reason: 'no data-disclosure element above the affiliate link' });
      }
    }
  }
  return problems;
}
