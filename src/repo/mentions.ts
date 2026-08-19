import { pool } from '../db';
import type { NormalizedMention } from '../normalize/dedup';

// --- Ingest -------------------------------------------------------------
// One multi-row upsert. ON CONFLICT (dedup_key) is what makes re-posting the
// same file a no-op (idempotent). The merge clauses mirror mergeMention() so
// re-ingesting never *loses* data: we keep the max engagement and prefer
// existing non-null fields.
//
// The `RETURNING (xmax = 0)` trick tells inserts apart from updates: on a
// freshly inserted row xmax is 0; on an updated row it is not.
export async function upsertMentions(
  rows: NormalizedMention[],
): Promise<{ inserted: number; updated: number }> {
  if (rows.length === 0) return { inserted: 0, updated: 0 };

  const cols = [
    'dedup_key',
    'external_id',
    'source',
    'title',
    'content',
    'url',
    'author',
    'published_at',
    'engagement',
  ];

  const values: unknown[] = [];
  const tuples = rows.map((r, i) => {
    const b = i * cols.length;
    values.push(
      r.dedup_key,
      r.external_id,
      r.source,
      r.title,
      r.content,
      r.url,
      r.author,
      r.published_at,
      r.engagement,
    );
    return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9})`;
  });

  const sql = `
    INSERT INTO mentions (${cols.join(', ')})
    VALUES ${tuples.join(', ')}
    ON CONFLICT (dedup_key) DO UPDATE SET
      external_id  = COALESCE(mentions.external_id, EXCLUDED.external_id),
      source       = EXCLUDED.source,
      title        = COALESCE(mentions.title, EXCLUDED.title),
      content      = CASE WHEN length(EXCLUDED.content) > length(mentions.content)
                          THEN EXCLUDED.content ELSE mentions.content END,
      author       = COALESCE(mentions.author, EXCLUDED.author),
      published_at = COALESCE(mentions.published_at, EXCLUDED.published_at),
      engagement   = GREATEST(mentions.engagement, EXCLUDED.engagement),
      updated_at   = now()
    RETURNING (xmax = 0) AS inserted;
  `;

  const res = await pool.query<{ inserted: boolean }>(sql, values);
  const inserted = res.rows.filter((r) => r.inserted).length;
  return { inserted, updated: res.rows.length - inserted };
}

// --- Search -------------------------------------------------------------
export interface SearchParams {
  q?: string;
  source?: string;
  from?: Date;
  to?: Date;
  limit: number;
  offset: number;
}

export async function searchMentions(p: SearchParams) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (p.q && p.q.trim() !== '') {
    params.push(p.q);
    where.push(
      `to_tsvector('english', coalesce(title,'') || ' ' || coalesce(content,'')) @@ plainto_tsquery('english', $${params.length})`,
    );
  }
  if (p.source && p.source.trim() !== '') {
    params.push(p.source);
    where.push(`lower(source) = lower($${params.length})`);
  }
  if (p.from) {
    params.push(p.from);
    where.push(`published_at >= $${params.length}`);
  }
  if (p.to) {
    params.push(p.to);
    where.push(`published_at <= $${params.length}`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countRes = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM mentions ${whereSql}`,
    params,
  );

  // Stable, documented sort order: newest first, id as a deterministic
  // tie-breaker so pagination never skips or repeats a row.
  params.push(p.limit);
  const limitIdx = params.length;
  params.push(p.offset);
  const offsetIdx = params.length;

  const dataRes = await pool.query(
    `SELECT id, external_id, source, title, content, url, author, published_at, engagement
     FROM mentions
     ${whereSql}
     ORDER BY published_at DESC NULLS LAST, id DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params,
  );

  return { data: dataRes.rows, total: countRes.rows[0].total };
}

// --- Stats --------------------------------------------------------------
export async function statsBySource() {
  const res = await pool.query(
    `SELECT source, count(*)::int AS count
     FROM mentions
     GROUP BY source
     ORDER BY count DESC, source ASC`,
  );
  return res.rows;
}

export async function statsByDay() {
  // Grouped by UTC calendar day. Rows with no published_at are excluded from a
  // time series (they have no position on the axis).
  const res = await pool.query(
    `SELECT to_char(date_trunc('day', published_at), 'YYYY-MM-DD') AS day,
            count(*)::int AS count
     FROM mentions
     WHERE published_at IS NOT NULL
     GROUP BY 1
     ORDER BY 1 ASC`,
  );
  return res.rows;
}
