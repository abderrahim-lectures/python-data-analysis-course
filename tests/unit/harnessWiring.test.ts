import {describe, expect, test} from 'vitest';
import {readFileSync, existsSync, readdirSync} from 'node:fs';

// Several of the site's bugs have been "a check that could never have failed":
// e2e suites that never ran in CI, an astro check that silently skipped, a CSP
// hardener that skipped pages without a policy. These pin the wiring so a
// future edit cannot quietly unwire it again.
const CONFIG = readFileSync('astro.config.mjs', 'utf8');
const BASE = readFileSync('src/layouts/Base.astro', 'utf8');
const WORKFLOW = readFileSync('.github/workflows/deploy.yml', 'utf8');
const PKG = JSON.parse(readFileSync('package.json', 'utf8')) as {
  scripts: Record<string, string>;
  engines?: {node?: string};
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe('the browser suites run in CI, not just locally', () => {
  test('the workflow serves the built site before the suites', () => {
    expect(WORKFLOW).toContain('astro preview');
    expect(WORKFLOW).toMatch(/wait-on|wait_on|sleep/);
  });

  test('every e2e suite is named in the workflow', () => {
    for (const suite of ['smoke', 'a11y', 'contrast', 'responsive', 'hreflang', 'lesson-runtime']) {
      expect(WORKFLOW, `${suite} not run in CI`).toContain(suite);
      expect(existsSync(`tests/e2e/${suite}.mjs`), `${suite}.mjs missing`).toBe(true);
    }
  });

  test('the workflow typechecks', () => {
    expect(WORKFLOW).toContain('tsc --noEmit');
  });
});

describe('prefetch does not punish keyboard users', () => {
  test('prefetchAll is off, so tabbing does not prefetch every anchor', () => {
    // 136 anchors on /projects/ each scheduled a prefetch on focus.
    expect(CONFIG).toContain('prefetchAll: false');
  });

  test('the links worth prefetching opt in explicitly', () => {
    const lesson = readFileSync('src/components/learn/LessonPage.astro', 'utf8');
    expect(lesson).toContain('data-astro-prefetch');
    expect(BASE).toContain('data-astro-prefetch');
  });
});

describe('the payload is not paid for on pages that do not use it', () => {
  test('the Supabase telemetry stack is fully removed', () => {
    // Anonymous page-view logging, the learner bar and anonymous auth were
    // retired in favour of GTM-only analytics. What was
    // "supabase-js is not a dependency any more" is now the whole stack:
    // no client lib, no REST components, no migrations, no env vars.
    expect(PKG.dependencies?.['@supabase/supabase-js']).toBeUndefined();
    expect(PKG.devDependencies?.['@supabase/supabase-js']).toBeUndefined();
    for (const gone of [
      'src/lib/supabaseAuth.ts',
      'src/components/PageViews.astro',
      'src/components/LearnerActivity.astro',
      'supabase',
    ]) {
      expect(existsSync(gone), `${gone} still present`).toBe(false);
    }
    expect(BASE.toLowerCase()).not.toContain('supabase');
    expect(WORKFLOW).not.toContain('PUBLIC_SUPABASE');
  });

  test('the KaTeX stylesheet is emitted from a flag, not imported unconditionally', () => {
    const lesson = readFileSync('src/components/learn/LessonPage.astro', 'utf8');
    expect(lesson).toContain('lessonHasMath');
    expect(lesson).not.toMatch(/^import 'katex\/dist\/katex\.min\.css';?$/m);
    expect(readFileSync('src/lib/remark-record-math.mjs', 'utf8')).toContain('hasMath');
  });

  test('Base supports a per-page head tag for that link', () => {
    expect(BASE).toContain('headExtra');
  });
});

describe('crawlable duplicates and error visibility', () => {
  test('alias project routes are noindex', () => {
    const detail = readFileSync('src/components/projects/ProjectDetail.astro', 'utf8');
    expect(detail).toContain('isAliasRoute');
    expect(detail).toContain('noindex={isAliasRoute}');
    expect(BASE).toContain('noindex,follow');
  });

  test('client errors and CSP violations are reported', () => {
    expect(BASE).toContain('unhandledrejection');
    expect(BASE).toContain('securitypolicyviolation');
    expect(BASE).toContain("'exception'");
  });
});

describe('XP rewards follow one convention across sections', () => {
  const xpOf = (path: string): number => Number(/^xpReward:\s*(\d+)$/m.exec(readFileSync(path, 'utf8'))?.[1] ?? 0);
  const files = (dir: string) => readdirSync(dir).filter((f: string) => f.endsWith('.md'));

  test('a track does not invent values outside its section', () => {
    // There is no single global number: Python normal is 10, Data Analysis
    // normal is 100 (its lessons are notebook-style deep dives), and hard is
    // 100 everywhere with two Data Analysis capstones at 150 and 200.
    // Statistics shipped with 15/20/25 because it was written later and nobody
    // checked, which made its 19 lessons worth 265 XP against 1190 and 2150 --
    // visibly odd on the learn hub, where the three cards sit side by side.
    // The invariant is that a section uses its own values consistently.
    const allowed: Record<string, number[]> = {
      'python-101': [10, 100],
      'data-analysis': [100, 150, 200],
      'statistics-101': [10, 100],
    };
    const wrong: string[] = [];
    for (const [section, ok] of Object.entries(allowed)) {
      for (const track of ['normal', 'hard']) {
        for (const f of files(`src/content/lessons/${section}/${track}`)) {
          const xp = xpOf(`src/content/lessons/${section}/${track}/${f}`);
          if (!ok.includes(xp)) wrong.push(`${section}/${track}/${f}: ${xp}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('hard lessons award 100 XP, except the two Data Analysis capstones', () => {
    const wrong: string[] = [];
    for (const section of ['python-101', 'data-analysis', 'statistics-101']) {
      for (const f of files(`src/content/lessons/${section}/hard`)) {
        const xp = xpOf(`src/content/lessons/${section}/hard/${f}`);
        if (xp !== 100 && xp !== 150 && xp !== 200) wrong.push(`${section}/hard/${f}: ${xp}`);
      }
    }
    expect(wrong).toEqual([]);
    // Statistics should not have invented its own tiers.
    for (const f of files('src/content/lessons/statistics-101/hard')) {
      expect(xpOf(`src/content/lessons/statistics-101/hard/${f}`), f).toBe(100);
    }
  });

  test('every locale of a section awards the same total', () => {
    const total = (dir: string): number =>
      files(`${dir}/normal`).reduce((n: number, f: string) => n + xpOf(`${dir}/normal/${f}`), 0) +
      files(`${dir}/hard`).reduce((n: number, f: string) => n + xpOf(`${dir}/hard/${f}`), 0);
    const base = 'src/content/lessons/statistics-101';
    const en = total(base);
    expect(en).toBeGreaterThan(0);
    for (const loc of ['es', 'fr', 'ar']) {
      expect(total(`src/content/lessons/${loc}/statistics-101`), loc).toBe(en);
    }
  });
});

describe('the Node floor explains itself', () => {
  test('a preflight names the installed version and the required floor', () => {
    expect(existsSync('scripts/check-node.mjs')).toBe(true);
    const check = readFileSync('scripts/check-node.mjs', 'utf8');
    expect(check).toContain('process.versions.node');
    expect(check).toContain('nvm install');
  });

  test('dev and build run it before anything else', () => {
    for (const script of ['predev', 'prebuild']) {
      expect(PKG.scripts[script], script).toMatch(/^node scripts\/check-node\.mjs/);
    }
  });

  test('the devcontainer image satisfies the floor', () => {
    // It shipped Node 20, so every Codespaces user hit the wall.
    const devcontainer = readFileSync('.devcontainer/devcontainer.json', 'utf8');
    expect(devcontainer).not.toContain('javascript-node:20');
    expect(devcontainer).toContain('javascript-node:22');
  });
});
