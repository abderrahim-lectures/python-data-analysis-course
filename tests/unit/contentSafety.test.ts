import {describe, expect, test} from 'vitest';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';

// Lessons and projects are Markdown rendered with allowDangerousHtml +
// rehype-raw, so anything the author writes as raw HTML ships as markup. The
// site solicits external project submissions; a merged file carrying
// `<script>` (or an on* handler, or a javascript: URL) would otherwise run on
// the site origin. Fenced code blocks and inline code are teaching examples
// and never render as HTML, so they are stripped before scanning.
function markdownFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) markdownFiles(p, out);
    else if (p.endsWith('.md')) out.push(p);
  }
  return out;
}

function stripCode(src: string): string {
  return src
    .replace(/^```[\s\S]*?^```/gm, '')
    .replace(/`[^`\n]*`/g, '');
}

const VECTORS: Array<[string, RegExp]> = [
  ['<script>', /<script\b/i],
  ['<iframe>', /<iframe\b/i],
  ['<object>', /<object\b/i],
  ['<embed>', /<embed\b/i],
  ['inline event handler', /\son[a-z]+\s*=\s*["']/i],
  ['javascript: URL', /javascript:/i],
  ['vbscript: URL', /vbscript:/i],
];

describe('authored Markdown cannot smuggle executable HTML', () => {
  const files = markdownFiles('src/content').filter((f) => !f.endsWith('.ipynb'));

  test.each(VECTORS)('no unquoted %s in any content file', (label, re) => {
    const offenders = files
      .filter((f) => re.test(stripCode(readFileSync(f, 'utf8'))))
      .map((f) => `${f}: ${label}`);
    expect(offenders).toEqual([]);
  });
});
