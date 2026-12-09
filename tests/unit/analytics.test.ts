import {describe, expect, test} from 'vitest';
import {readFileSync} from 'node:fs';

// Analytics used to be a GA4 gtag.js tag wired to PUBLIC_GA_ID. It shipped
// dead for a long time (the variable was never set in CI), then lived on as
// consent-gated gtag.js. It is now a consent-gated Google Tag Manager
// container (GTM-WL9WVGRS) hardcoded in the layout: container IDs are public
// by design, so there is no variable to forget and no deploy-time wiring to
// silently lose again.
const BASE = readFileSync('src/layouts/Base.astro', 'utf8');
const WORKFLOW = readFileSync('.github/workflows/deploy.yml', 'utf8');

describe('analytics is wired end to end', () => {
  test('the layout loads the GTM container', () => {
    expect(BASE).toContain("'https://www.googletagmanager.com/gtm.js?id='");
    expect(BASE).toContain("var ID = 'GTM-WL9WVGRS'");
    expect(BASE).toContain("'js', new Date()");
  });

  test('no analytics env vars are required anywhere', () => {
    // GTM-WL9WVGRS is baked into the layout; GA4 and Supabase are gone.
    expect(WORKFLOW).not.toContain('PUBLIC_GA_ID');
    expect(WORKFLOW).not.toContain('PUBLIC_SUPABASE');
    expect(BASE).not.toContain('PUBLIC_GA_ID');
    expect(BASE).not.toContain('PUBLIC_SUPABASE');
  });

  test('the CSP allows every host GTM/GA4 talks to', () => {
    const csp = /content=\{`([^`]*Content-Security-Policy|default-src[^`]*)`\}/.exec(BASE)?.[1] ?? BASE;
    const connect = /connect-src ([^;]*)/.exec(BASE)?.[1] ?? '';
    expect(connect).toContain('*.google-analytics.com');
    expect(connect).toContain('*.analytics.google.com');
    expect(connect).toContain('googletagmanager.com');
    expect(csp.length).toBeGreaterThan(0);
  });

  test('the CSP does not allow data: scripts', () => {
    // A hash list cannot govern an injected `<script src="data:...">`; the
    // data: scheme source would let it run. The ClientRouter's data:
    // placeholder is rewritten to a same-origin empty module postbuild
    // (scripts/harden-csp.mjs).
    const scriptSrc = /script-src ([^;]*)/.exec(BASE)?.[1] ?? '';
    expect(scriptSrc).not.toContain('data:');
  });

  test('the CSP no longer allows Supabase', () => {
    expect(BASE).not.toContain('supabase.co');
  });
});

describe('the container owns page views; the site only reports errors', () => {
  test('no manual page_view is pushed', () => {
    // The deployed GTM container's enhanced measurement already sends one
    // page_view per hard load and per ClientRouter history change; a second,
    // manual push double-counted every view.
    expect(BASE).not.toContain("'event', 'page_view'");
  });

  test('the container still loads after consent on every page', () => {
    expect(BASE).toContain('function maybeLoad()');
    expect(BASE).toContain("addEventListener('astro:page-load', maybeLoad)");
  });

  test('the loader is idempotent so gtm.js is appended once', () => {
    expect(BASE).toContain('if (window.__pydaGtm) return;');
  });

  test('consent is checked on every load attempt', () => {
    expect(BASE).toMatch(/function consented\(\)[\s\S]*pda:analytics-consent/);
    expect(BASE).toContain('if (!consented()) return;');
  });

  test('client errors and CSP violations are still reported', () => {
    expect(BASE).toContain("'event', 'exception'");
    expect(BASE).toContain('securitypolicyviolation');
  });
});
