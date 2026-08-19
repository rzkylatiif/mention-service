import { describe, it, expect } from 'vitest';
import { normalizeSource } from '../src/normalize/source';
import { parseEngagement } from '../src/normalize/engagement';
import { cleanContent } from '../src/normalize/content';
import { parsePublishedAt } from '../src/normalize/date';

describe('normalizeSource', () => {
  it('collapses variant spellings to one canonical name', () => {
    expect(normalizeSource('The Star')).toBe('The Star');
    expect(normalizeSource('thestar')).toBe('The Star');
    expect(normalizeSource('malaysiakini ')).toBe('Malaysiakini');
    expect(normalizeSource('TWITTER')).toBe('Twitter');
  });

  it('falls back to Title Case for unknown sources', () => {
    expect(normalizeSource('some blog')).toBe('Some Blog');
    expect(normalizeSource('')).toBe('Unknown');
  });
});

describe('parseEngagement', () => {
  it('parses strings with thousands separators', () => {
    expect(parseEngagement('1,204')).toBe(1204);
    expect(parseEngagement('3,402')).toBe(3402);
  });

  it('passes numbers through and defaults missing to 0', () => {
    expect(parseEngagement(412)).toBe(412);
    expect(parseEngagement(null)).toBe(0);
    expect(parseEngagement(undefined)).toBe(0);
  });
});

describe('cleanContent', () => {
  it('strips tags and decodes entities', () => {
    expect(cleanContent('<p>buoyed by&nbsp;improved sentiment.</p>')).toBe(
      'buoyed by improved sentiment.',
    );
  });

  it('removes script blocks entirely (no XSS leaks through)', () => {
    expect(cleanContent('<p>Floods.</p><script>alert(1)</script>')).toBe('Floods.');
  });
});

describe('parsePublishedAt', () => {
  it('handles ISO with Z', () => {
    expect(parsePublishedAt('2026-08-10T08:15:00Z')?.toISOString()).toBe(
      '2026-08-10T08:15:00.000Z',
    );
  });

  it('treats naive datetime as UTC', () => {
    expect(parsePublishedAt('2026-08-10 08:20:00')?.toISOString()).toBe(
      '2026-08-10T08:20:00.000Z',
    );
  });

  it('handles unix epoch seconds', () => {
    expect(parsePublishedAt(1786435200)?.toISOString()).toBe(
      new Date(1786435200 * 1000).toISOString(),
    );
  });

  it('handles DD/MM/YYYY as day-first', () => {
    expect(parsePublishedAt('11/08/2026')?.toISOString()).toBe(
      '2026-08-11T00:00:00.000Z',
    );
  });

  it('returns null for missing dates', () => {
    expect(parsePublishedAt(null)).toBeNull();
    expect(parsePublishedAt('')).toBeNull();
  });
});
