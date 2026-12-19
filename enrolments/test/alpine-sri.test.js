import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';

// vouchers#227: Alpine runs with every staff permission, so the CDN copy is
// pinned to one exact version with a Subresource Integrity hash. A floating
// tag (3.x.x) would load whatever the CDN serves next.

const PAGES = ['index.html', 'settings.html', 'students.html'];
const read = (page) => readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
const alpineTags = (html) => html.match(/<script[^>]*alpinejs[^>]*><\/script>/g) ?? [];

describe('Alpine is pinned with SRI on every enrolment page', () => {
  test.each(PAGES)('%s loads one exact version with integrity + crossorigin', (page) => {
    const tags = alpineTags(read(page));
    expect(tags).toHaveLength(1);
    expect(tags[0]).toMatch(/alpinejs@\d+\.\d+\.\d+\//);
    expect(tags[0]).toMatch(/integrity="sha384-[A-Za-z0-9+/=]{64}"/);
    expect(tags[0]).toMatch(/crossorigin="anonymous"/);
  });

  test('all three pages load the same tag', () => {
    expect(new Set(PAGES.map((p) => alpineTags(read(p))[0])).size).toBe(1);
  });
});
