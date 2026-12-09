// Same-origin synchronization barrier for Astro's ClientRouter.
// scripts/harden-csp.mjs rewrites the router's `data:application/javascript,`
// placeholder to this file, so script-src never needs to allow `data:` (which
// would let markup injected into a lesson run arbitrary code). Must stay
// empty: it is only awaited for its load/error event.
