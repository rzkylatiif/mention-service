import { describe, it, expect } from 'vitest';
import {
  normalizeMention,
  dedupeBatch,
  canonicalUrl,
} from '../src/normalize/dedup';

describe('canonicalUrl', () => {
  it('lowercases host and drops fragment + trailing slash', () => {
    expect(canonicalUrl('https://Example.com/a/#top')).toBe('https://example.com/a');
  });
});

describe('dedupeBatch', () => {
  it('collapses the same article arriving under different sources/ids', () => {
    const raw = [
      {
        external_id: 'str-99120',
        source: 'The Star',
        title: 'Ringgit strengthens against US dollar',
        content: '<p>The ringgit opened higher, buoyed by improved sentiment.</p>',
        url: 'https://www.thestar.com.my/business/2026/08/10/ringgit-strengthens',
        engagement: 412,
        published_at: '2026-08-10T08:15:00Z',
      },
      {
        external_id: 'str-99120',
        source: 'The Star',
        title: 'Ringgit strengthens against US dollar',
        content: '<p>The ringgit opened higher, buoyed by improved sentiment.</p>',
        url: 'https://www.thestar.com.my/business/2026/08/10/ringgit-strengthens',
        engagement: 415,
        published_at: '2026-08-10T08:15:00Z',
      },
      {
        external_id: 'nst-40021',
        source: 'thestar',
        title: 'Ringgit Strengthens Against US Dollar',
        content: 'The ringgit opened higher.',
        url: 'https://www.thestar.com.my/business/2026/08/10/ringgit-strengthens',
        engagement: '1,204',
        published_at: '2026-08-10 08:20:00',
      },
    ];

    const out = dedupeBatch(raw.map(normalizeMention));

    expect(out).toHaveLength(1);
    expect(out[0].engagement).toBe(1204); // max across the three
    expect(out[0].source).toBe('The Star'); // canonicalised
    // richer (longer) content is kept
    expect(out[0].content).toContain('buoyed by improved sentiment');
  });

  it('keeps different URLs as distinct mentions even with similar titles', () => {
    const raw = [
      { source: 'Malaysiakini', title: 'GDP outlook', content: 'x', url: 'https://www.malaysiakini.com/news/1201' },
      { source: 'malaysiakini ', title: 'GDP outlook', content: 'x', url: 'https://www.malaysiakini.com/news/1202' },
    ];

    const out = dedupeBatch(raw.map(normalizeMention));
    expect(out).toHaveLength(2);
  });
});
