# Application audit — December 2026

Four independent reviewers (security/privacy, client runtime, i18n/content,
build/perf/SEO/a11y) audited the repository; a second adversarial pass
reproduced every finding against the source and the built site before it was
accepted. 30 findings were reported, 2 were refuted, 28 were confirmed and all
28 are fixed. Every fix was re-verified with the unit suite, a production
build, and the six browser suites.

Method: the reviewers read `src/`, `tests/`, config and the current `dist/`,
and probed behavior with headless Chrome where a claim depended on runtime
behavior (CSP enforcement, GTM delivery, clipboard, `location.reload`
cancellation). Findings below are the confirmed set; the two refuted claims are
recorded at the end so they are not re-litigated.

## Confirmed findings and fixes

### Security and privacy

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| S1 | High | `script-src` allowed `data:`, and lesson Markdown renders raw HTML (`allowDangerousHtml` + `rehype-raw`). A merged Markdown file containing `<script src="data:text/javascript,…">` executed on the site origin. | Removed `data:` from `script-src`; `scripts/harden-csp.mjs` now rewrites Astro's ClientRouter barrier (`data:application/javascript,`) to the same-origin `public/astro-empty-module.js`. Added `tests/unit/contentSafety.test.ts`: a fence/inline-code-aware scan rejects `<script>`, `<iframe>`, `<object>`, `<embed>`, `on*=`, `javascript:` and `vbscript:` in authored content. |
| S2 | High | Analytics consent defaulted to on, so gtm.js reached Google before any choice; the deployed container (`G-D4Y9WLV40H`) has enhanced measurement and user-provided-data auto-collection, while the page claimed "No data ever leaves the device" / "No personal data leaves this site". | Consent copy rewritten in all four locales to disclose Google Analytics page views; the pedagogy privacy paragraph now scopes the local-only promise to progress and names analytics as a separate opt-out. See "Residual recommendations" for the consent-default and container-settings decisions, which are not repo changes. |
| S3 | Medium | JSON-LD and `#pyodide-i18n` JSON were inserted with `set:html={JSON.stringify(...)}`; a title/description containing `</script>` could break out. | Added `jsonForScript()` in `Base.astro` (escapes `<` as `<`) and applied it to both blocks. |
| S4 | Medium | Google Fonts and third-party project badges (Colab/Kaggle/Binder) were fetched before consent, contradicting the old absolute privacy wording. | Both are now self-hosted: the latin/latin-ext faces sit under `public/fonts/` with local `@font-face` rules, the three badge SVGs under `public/img/badges/` (1,597 content references rewritten), and the CSP no longer allows the Google Fonts hosts or arbitrary `https:` images. |
| S5 | Low | A consent-change reload could be canceled by the running-Pyodide `beforeunload` prompt, leaving the new consent stored while the old container kept running. | One-shot `window.__pydaConsentReload` flag lets the consent reload skip the leave-site prompt. |
| S6 | Low | `404.astro`'s scripts were hoisted above the CSP `<meta>`, so the policy did not apply to them. | All three scripts moved inside `<Base>` (rendered after the CSP in `<head>`); the two inline scripts gained `data-astro-rerun`. A build check of `dist/404.html` confirms CSP precedes every script. |

### Client runtime

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| R1 | High | "Copy my code" reported "Copied" but only selected the textarea — nothing reached the clipboard, and progress exists only in localStorage. | Imported the existing `copyToClipboard()`; success is reported only when the copy resolves. On refusal the code stays selected and a new `progress_portable_manual` message asks for a manual copy. |
| R2 | Medium | Learn-hub lesson search stopped responding after the first visit: the inline module is deduped by the router, leaving listeners on the detached input. | Search wiring moved into `initLessonSearch()` with a per-element guard, re-run on `astro:page-load` + readyState fallback. |
| R3 | Medium | Portable progress export/import buttons died on the second `/progress` visit for the same reason (module-level wiring, fresh DOM). | Wrapped in `bindPortable()`, re-bound per page-load with dataset guards, nodes re-queried per click. |
| R4 | Medium | Progress-page labels reverted to the entry language after a soft locale switch (`#progress-i18n` parsed once at module scope). | Page data is re-read on every `initPage()`; all render functions read from the refreshed `I18N`. |
| R5 | Medium | On direct `/progress` loads the card rendered before the daily login was paid (header bar and card disagreed; smoke test encoded the stale value). | `render()` now calls `awardDailyLogin()` (idempotent per day) before reading state; smoke expectation corrected to 180 (150 + 25 repair + 5 login). |
| R6 | Low | 404 copy and shared-playground locale stuck to the first 404 of the session (inline scripts deduped). | `data-astro-rerun` on both inline scripts. |
| R7 | Low | Busy-overlay status text stayed in the entry language after a locale switch (`#pyodide-i18n` cached in a once-per-session closure). | Parsed per event via `pyodideI18n()` in the loading/progress handlers. |
| R8 | Low | Quiz and project-view XP never refreshed the header bar or level-up overlay; awards appeared to vanish until the next load. | New `pda:xp-changed` event dispatched by `quiz.client.ts`, `Quiz.astro` and `ProjectDetail.astro`; `gamestrip.client.ts` listens and re-renders. |

### i18n, content and routing

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| I1 | High | 95 localized project files omitted `difficulty` (silently defaulted to "beginner") and 13 contradicted the English twin; `estimatedMinutes` drifted in 11 files. | Synced `difficulty`/`estimatedMinutes` from the English twin across `src/content/projects/{ar,es,fr}`; `tests/unit/contentMetadata.test.ts` pins the invariant. |
| I2 | High | Six localized statistics lessons 18/19 were attached to `applied-statistics` instead of `inference-and-reporting` (0 lessons in module 07, 4 in 06). | Remapped all six files; pinned by the same test. |
| I3 | Medium | Statistics references pages advertised the learn hubs as hreflang alternates and locale-switch targets. | `navWordAlternates('statisticsReferences')`; the strict hreflang suite now covers these routes. |
| I4 | Medium | Paraglide parsed `notebook.{ar,es,fr}.ipynb` as a message placeholder, rendering `notebook.undefined.ipynb` twice on all four guide pages. | Rewrote the strings as three explicit filenames in all four locales. |
| I5 | Medium | Project tag chips and filter labels were English-only on localized pages, and search matched only English tags. | New `src/lib/tagLabels.ts` (52 tags × es/fr/ar); listing, cards, detail pages and the homepage render localized labels while `data-tags` keeps the English keys; the search haystack includes both. Test asserts full vocabulary coverage. |
| I6 | Medium | Beginner Python-error hints were hardcoded English on every localized lesson. | `friendlyError.ts` now accepts locale-resolved hints; `pythonRunnerCore.ts` passes ten `friendly_error_*` messages (four locales), with the English map as fallback. Original matching and dataset-hint logic preserved. |
| I7 | Low | Contributor role read "Course author and maintainer" on all localized contributors pages. | Role keyed through `contributors_role_author`; rendered via the message layer. |
| I8 | Low | "Changelog" and "Playground" stayed English in es/fr/ar (allow-listed by the i18n test). | Translated; both keys removed from the SHARED allowlist so parity enforces them. |
| I9 | — | 719 internal content links omitted the served trailing slash, each costing a 301. | Fence- and inline-code-aware sweep of `src/content`; link builders and module prev/next links updated. Non-code no-slash hrefs in `dist`: 0. |

### Build, performance, SEO, accessibility

| # | Severity | Finding | Fix |
|---|----------|---------|-----|
| B1 | Medium | GTM page views were counted twice: the container's enhanced measurement sends page_view (including ClientRouter history changes) and the site pushed a manual one. | Removed the manual `page_view` push; the site now only pushes exception/CSP events, which the Google tag also delivers. Comments, README and changelog corrected. Verified against the deployed container's config with intercepted collect requests. |
| B2 | Medium | Contact CTA hover text failed WCAG AA in dark mode (4.33:1). | Hover no longer changes the background; it underlines and lifts, so the resting (passing) pair is kept. |
| B3 | Medium | Project canonicals, og:url and internal hrefs omitted the trailing slash while the site serves directory URLs (301s; canonical ≠ served URL). | `Base.astro` normalizes canonical, hreflang, og:url and locale-switch URLs; `routeSegments` builders, nav/footer links and module nav emit the slash. |
| B4 | Medium | Hreflang alternates used no-slash URLs, conflicting with canonicals; the e2e suite stripped slashes and could not detect it. | Alternates are slash-normalized; `tests/e2e/hreflang.mjs` now requires every alternate to equal the canonical URL of the page it targets, and covers contact + references routes (80 alternates, 16 pages). |
| B5 | Medium | The shipped `architecture.html` still showed the removed Supabase path and had no meta description (the only built page without one). | Regenerated from the runtime source with the archify skill (candidate updated, finalize + browser-check pass): the GTM → GA4 consent chain replaces Supabase. `scripts/inject-csp.mjs` now adds the missing description and canonical postbuild, so regenerations keep them. |

## Refuted claims (recorded, not fixed)

- "GTM custom page_view/exception events never reach GA4 because the container
  has no matching triggers." Refuted: the GA4 Google tag processes the gtag()
  command queue; probes showed page_view and exception collect requests. The
  real defect was double counting (B1), fixed above.
- "The GTM bootstrap never fires the container's Google tag." Same refutation;
  probes showed both the automatic and the manual hit arriving.

## Verification evidence

- `npm run test`: 1806 passed, 43 files (includes the new content-safety,
  project-metadata and tag-label tests)
- `npx tsc --noEmit`: clean
- `npm run build`: 1429 pages, 1430 files CSP-hardened, router barrier patched
- `npm audit --omit=dev`: 0 vulnerabilities
- Browser suites against `astro preview`: smoke 42/42, hreflang 80/80, a11y 0
  issues, contrast 0 failures, responsive no overflow, lesson-runtime 9/9
- Built-output checks: 0 `data:` in any `script-src`, 0 plain email/mailto,
  0 `notebook.undefined`, 0 onboarding remnants, 0 non-code no-slash internal
  hrefs, GTM loader on every page

## Residual recommendations (not applied here)

1. **Consent default and container settings.** Analytics is opt-out by product
   design (unchanged). For EU/UK visitors that is legally risky, and the
   container's GA4 tag currently auto-collects user-provided data (email,
   phone, address). Recommend enabling only Google Signals/consent mode as
   appropriate in the GTM console, turning off user-provided-data collection
   for this site, and considering opt-in instead of opt-out.
2. **Verify the GTM container settings in Google's console** (unchanged by
   this work): user-provided-data auto-collection and enhanced measurement are
   configured in the container, not in this repository.
