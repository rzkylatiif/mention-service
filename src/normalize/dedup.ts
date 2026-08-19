import { createHash } from 'node:crypto';
import { normalizeSource } from './source';
import { parsePublishedAt } from './date';
import { parseEngagement } from './engagement';
import { cleanContent } from './content';

// Shape of a record as it arrives in seed_mentions.json (everything optional
// because the data is messy).
export interface RawMention {
  external_id?: string | null;
  source?: string | null;
  title?: string | null;
  content?: string | null;
  url?: string | null;
  author?: string | null;
  published_at?: string | number | null;
  engagement?: string | number | null;
}

// Shape after normalization -- exactly the columns we store.
export interface NormalizedMention {
  dedup_key: string;
  external_id: string | null;
  source: string;
  title: string | null;
  content: string;
  url: string | null;
  author: string | null;
  published_at: Date | null;
  engagement: number;
}

// --- Duplicate rule -----------------------------------------------------
// We treat two records as the same mention when they resolve to the same
// canonical URL. Rationale (full version in README):
//   * A URL is the one stable, source-independent identity for a web article
//     or a social post. In the seed data the same Star article appears three
//     times -- twice under external_id "str-99120" and once relabelled as
//     source "thestar" with id "nst-40021" -- but all three share one URL.
//   * external_id is per-pipeline and unreliable, so it is NOT the key.
//   * Two DIFFERENT URLs are kept as different mentions even when the titles
//     look similar (e.g. The Star vs NST both reporting the tourism figure).
//     For media monitoring that is correct: two outlets covering one story is
//     two mentions, and counting that coverage is the whole point.
// Records with no URL fall back to a content hash so they still de-duplicate.

export function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    u.host = u.host.toLowerCase();
    let out = u.toString();
    if (out.endsWith('/')) out = out.slice(0, -1);
    return out;
  } catch {
    return url.trim();
  }
}

export function buildDedupKey(m: {
  url: string | null;
  source: string;
  title: string | null;
  content: string;
}): string {
  if (m.url && m.url.trim() !== '') {
    return 'url:' + canonicalUrl(m.url);
  }
  const basis = `${m.source}|${(m.title ?? '').toLowerCase().trim()}|${m.content
    .toLowerCase()
    .trim()}`;
  return 'hash:' + createHash('sha1').update(basis).digest('hex');
}

export function normalizeMention(raw: RawMention): NormalizedMention {
  const source = normalizeSource(raw.source);
  const title = raw.title && raw.title.trim() !== '' ? raw.title.trim() : null;
  const content = cleanContent(raw.content);
  const url = raw.url && raw.url.trim() !== '' ? raw.url.trim() : null;

  return {
    dedup_key: buildDedupKey({ url, source, title, content }),
    external_id: raw.external_id ?? null,
    source,
    title,
    content,
    url,
    author: raw.author && raw.author.trim() !== '' ? raw.author.trim() : null,
    published_at: parsePublishedAt(raw.published_at),
    engagement: parseEngagement(raw.engagement),
  };
}

// Collapse duplicates WITHIN a single batch before touching the DB. Two reasons:
//   1. Postgres' ON CONFLICT cannot update the same row twice in one statement,
//      and the seed batch contains same-key rows -- so this avoids an error.
//   2. It lets us apply merge rules deterministically (keep the max engagement,
//      prefer non-null / richer fields) rather than letting last-write win.
export function dedupeBatch(rows: NormalizedMention[]): NormalizedMention[] {
  const byKey = new Map<string, NormalizedMention>();
  for (const row of rows) {
    const existing = byKey.get(row.dedup_key);
    byKey.set(row.dedup_key, existing ? mergeMention(existing, row) : row);
  }
  return [...byKey.values()];
}

function mergeMention(a: NormalizedMention, b: NormalizedMention): NormalizedMention {
  return {
    dedup_key: a.dedup_key,
    external_id: a.external_id ?? b.external_id,
    source: a.source, // same dedup_key -> same canonical source; keep first
    title: a.title ?? b.title, // prefer a real title over null
    content: a.content.length >= b.content.length ? a.content : b.content, // richer
    url: a.url ?? b.url,
    author: a.author ?? b.author,
    published_at: a.published_at ?? b.published_at,
    engagement: Math.max(a.engagement, b.engagement), // metrics grow over time
  };
}
