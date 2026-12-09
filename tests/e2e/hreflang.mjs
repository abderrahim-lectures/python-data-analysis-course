// Hreflang alternate integrity check (no Chrome needed — pure HTTP).
//
//   BASE_URL=http://localhost:4331 node tests/e2e/hreflang.mjs
//
// Two invariants, because the first one alone let a real bug through: every
// `rel="alternate"` on a page must resolve to an existing page, AND its URL
// must equal the canonical URL of the page it points at. Alternates without
// the trailing slash the site serves (or pointing at a different page, e.g.
// a references page advertising the learn hub) both passed the old
// existence-only check and 301'd or misled crawlers.
import {accessSync} from 'node:fs';
import {join} from 'node:path';

const BASE = process.env.BASE_URL ?? 'http://localhost:4321';

const PAGES = [
  '/',
  '/contact',
  '/es/contacto',
  '/fr/contact',
  '/ar/%D8%AA%D9%88%D8%A7%D8%B5%D9%84',
  '/statistics-references',
  '/es/bibliografia-estadistica',
  '/fr/references-statistiques',
  '/ar/%D9%85%D8%B1%D8%A7%D8%AC%D8%B9-%D8%A7%D9%84%D8%A5%D8%AD%D8%B5%D8%A7%D8%A1',
  '/projects/data-visualization',
  '/projects/agentic-code-reviewer',
  '/learn/python-101/normal',
  '/learn/data-analysis/normal/lessons/01-series-basics',
  '/es/',
  '/fr/',
  '/ar/',
];

const distRoot = 'dist';
function routeExists(path) {
  const p = path.replace(/^\/+/, '').replace(/\/+$/, '');
  if (p === '') return true;
  // Astro emits <dir>/index.html for every page route.
  const candidate = p.endsWith('.html') ? join(distRoot, p) : join(distRoot, p, 'index.html');
  try { accessSync(candidate); return true; } catch { return false; }
}

const errors = [];
let checked = 0;

// Fetch each target once (from the server under test, not from whatever
// absolute host the alternate names) and cache its canonical pathname.
const canonicalCache = new Map();
async function canonicalPathOf(pathname) {
  if (canonicalCache.has(pathname)) return canonicalCache.get(pathname);
  const res = await fetch(`${BASE}${pathname}`);
  const html = await res.text();
  const canonicalHref = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const value = canonicalHref ? decodeURIComponent(new URL(canonicalHref).pathname) : null;
  canonicalCache.set(pathname, value);
  return value;
}

for (const page of PAGES) {
  const res = await fetch(`${BASE}${page}`);
  if (!res.ok) {
    errors.push(`${page}: page itself returned ${res.status}`);
    continue;
  }
  const html = await res.text();
  const hrefs = [...html.matchAll(/rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => ([m[1], m[2]]));
  checked += hrefs.length;
  for (const [hreflang, href] of hrefs) {
    const path = decodeURIComponent(new URL(href).pathname);
    if (!routeExists(path)) {
      errors.push(`${page}: alternate ${hreflang} -> ${path} does not exist in dist`);
      continue;
    }
    if (!path.endsWith('/')) {
      errors.push(`${page}: alternate ${hreflang} -> ${path} lacks the served trailing slash`);
      continue;
    }
    const targetCanonical = await canonicalPathOf(encodeURI(path));
    if (targetCanonical !== null && targetCanonical !== path) {
      errors.push(`${page}: alternate ${hreflang} -> ${path} != canonical ${targetCanonical} of that page`);
    }
  }
}

if (errors.length) {
  console.error(`${errors.length} hreflang error(s) across ${PAGES.length} page(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`${checked} alternate link(s) across ${PAGES.length} page(s): all resolve to their canonicals`);
