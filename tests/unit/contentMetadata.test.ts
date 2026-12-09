import {describe, expect, test} from 'vitest';
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {parse as parseYaml} from 'yaml';
import {PROJECT_TAGS} from '../../src/lib/projectArt';
import {TAG_LABELS} from '../../src/lib/tagLabels';

// Metadata drift between an English project and its localized twin is
// invisible: the cards render identically, only the level badge and the
// estimated time are wrong. The audit found 95 localized projects missing
// `difficulty` entirely (silently defaulting to "beginner") and six Spanish
// files contradicting their English twin. These tests pin the sync.
const DIR = 'src/content/projects';
const LOCALES = ['ar', 'es', 'fr'] as const;

function frontmatter(path: string): Record<string, unknown> {
  const src = readFileSync(path, 'utf8');
  const m = /^---\n([\s\S]*?)\n---/.exec(src);
  return m ? (parseYaml(m[1]) as Record<string, unknown>) : {};
}

describe('localized project metadata matches its English twin', () => {
  test.each(LOCALES)('%s projects carry the English difficulty', (loc) => {
    const english = new Set(readdirSync(DIR).filter((f) => f.endsWith('.md')));
    const wrong: string[] = [];
    for (const file of readdirSync(`${DIR}/${loc}`).filter((f) => f.endsWith('.md'))) {
      if (!english.has(file)) continue;
      const en = frontmatter(`${DIR}/${file}`);
      const tr = frontmatter(`${DIR}/${loc}/${file}`);
      if (en.difficulty !== undefined && tr.difficulty !== en.difficulty) {
        wrong.push(`${loc}/${file}: difficulty ${String(tr.difficulty)} != ${String(en.difficulty)}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test.each(LOCALES)('%s projects mirror estimatedMinutes (or omit it)', (loc) => {
    const english = new Set(readdirSync(DIR).filter((f) => f.endsWith('.md')));
    const wrong: string[] = [];
    for (const file of readdirSync(`${DIR}/${loc}`).filter((f) => f.endsWith('.md'))) {
      if (!english.has(file)) continue;
      const en = frontmatter(`${DIR}/${file}`);
      const tr = frontmatter(`${DIR}/${loc}/${file}`);
      if (en.estimatedMinutes !== undefined && tr.estimatedMinutes !== en.estimatedMinutes) {
        wrong.push(`${loc}/${file}: estimatedMinutes ${String(tr.estimatedMinutes)} != ${String(en.estimatedMinutes)}`);
      }
      if (en.estimatedMinutes === undefined && tr.estimatedMinutes !== undefined) {
        wrong.push(`${loc}/${file}: invents estimatedMinutes ${String(tr.estimatedMinutes)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('every project tag has a localized label', () => {
  const tags = [...new Set(Object.values(PROJECT_TAGS).flat())];
  test.each(LOCALES)('%s labels the whole tag vocabulary', (loc) => {
    const missing = tags.filter((t) => !(t in TAG_LABELS[loc]));
    expect(missing).toEqual([]);
  });

  test('labels are non-empty', () => {
    for (const loc of LOCALES) {
      for (const tag of tags) expect(TAG_LABELS[loc][tag]?.trim(), `${loc}:${tag}`).toBeTruthy();
    }
  });
});

describe('localized statistics lessons belong to their English module', () => {
  test('hard lessons 18 and 19 use inference-and-reporting in every locale', () => {
    const files = [
      ...['ar', 'es', 'fr'].flatMap((loc) => [
        `src/content/lessons/${loc}/statistics-101/hard/18-multiple-regression-and-confounding.md`,
        `src/content/lessons/${loc}/statistics-101/hard/19-uncertainty-in-the-real-world.md`,
      ]),
      'src/content/lessons/statistics-101/hard/18-multiple-regression-and-confounding.md',
      'src/content/lessons/statistics-101/hard/19-uncertainty-in-the-real-world.md',
    ];
    for (const f of files) {
      expect(existsSync(f), f).toBe(true);
      expect(frontmatter(f).module, f).toBe('inference-and-reporting');
    }
  });
});
