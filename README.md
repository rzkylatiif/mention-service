# Mention Service

A small backend slice of a media-monitoring platform. It ingests raw
"mentions" (articles and social posts), normalises the messy input, stores them
in PostgreSQL, and exposes search and stats endpoints.

- `POST /internal/mentions/bulk` — idempotent bulk ingest
- `GET  /mentions` — keyword / source / date search with pagination
- `GET  /mentions/stats?group_by=source|day` — counts for a dashboard chart

Stack: **Node.js + TypeScript + Express**, **PostgreSQL** (via `pg`, no ORM).
Schema lives in a committed SQL file, not a GUI.

---

## How to run (clone → working endpoint)

**Requirements:** Node ≥ 20 and a PostgreSQL 16 database. Docker is optional and
only used to spin up that database.

```bash
# 1. Install dependencies
npm install

# 2. Start PostgreSQL. Either use the provided compose file...
docker compose up -d
# ...or point at your own Postgres by editing DATABASE_URL below.

# 3. Configure the connection
cp .env.example .env        # defaults match docker-compose.yml

# 4. Create the schema (runs db/schema.sql)
npm run migrate

# 5. Start the service
npm run dev                 # http://localhost:3000  (health: /health)

# 6. Load the sample data (in a second terminal, while the server runs)
npm run seed
```

`npm run seed` posts `db/seed_mentions.json` to the ingest endpoint and prints
the result. You can run it twice to prove idempotency — the second run inserts 0
new rows.

### Try it with curl

```bash
# ingest
curl -X POST http://localhost:3000/internal/mentions/bulk \
  -H 'Content-Type: application/json' \
  --data @db/seed_mentions.json

# search
curl 'http://localhost:3000/mentions?q=ringgit&limit=5'
curl 'http://localhost:3000/mentions?source=The%20Star'
curl 'http://localhost:3000/mentions?from=2026-08-12&to=2026-08-14'

# stats
curl 'http://localhost:3000/mentions/stats?group_by=source'
curl 'http://localhost:3000/mentions/stats?group_by=day'
```

### Tests

```bash
npm test        # vitest — covers normalisation + the dedup rule
```

---

## Schema, and why

A single table, `mentions` (see `db/schema.sql`). The dataset is one flat
entity, and every query we serve is against that entity, so a single well-indexed
table is the simplest thing that fits. There is nothing to normalise into a
second table without inventing requirements the brief doesn't have.

Key columns:

| column | why |
| --- | --- |
| `dedup_key` (`UNIQUE`) | The identity of a mention. The `UNIQUE` constraint is what enforces idempotency at the database level. |
| `external_id` | Kept for traceability only. **Not** unique — the same article arrives under different external_ids, so it can't be the identity. |
| `source` | Stored already-normalised (`"thestar"` → `"The Star"`) so filtering and grouping are meaningful. |
| `content` | Stored as HTML-stripped, entity-decoded plain text. |
| `published_at` (`TIMESTAMPTZ`, nullable) | Parsed from several input formats. Nullable because some records genuinely have no date. |
| `engagement` (`INTEGER`) | Parsed from values like `"1,204"`. |

Indexes: `source`, `published_at`, and a **GIN full-text index** on
`title + content` to back keyword search.

---

## Duplicate-detection rule, and why

**Two records are the same mention when they resolve to the same canonical URL.**

Canonicalisation = lowercase host, drop the URL fragment and any trailing slash.
For records with no URL (none in this dataset, but possible), we fall back to a
SHA-1 hash of `source + title + content`.

Why the URL:

- It is the one **stable, source-independent identity** of a web article or
  social post. In the seed data the same Star article appears three times: twice
  under `external_id: str-99120`, and once **relabelled** as `source: thestar`
  with `external_id: nst-40021`. All three share one URL, so URL collapses them;
  `external_id` would not.
- I deliberately **do not** fuzzy-match on title/content. Two *different* URLs
  stay as two mentions even when they look alike — e.g. The Star and NST both
  reporting the same tourism figure, or Malaysiakini's `/news/1201` and
  `/news/1202`. For media monitoring that is the *correct* behaviour: two outlets
  covering one story is two mentions, and counting that coverage is the point.
  Fuzzy title-merging would silently undercount and is hard to make
  deterministic.

Merging duplicates (both in-batch and on re-ingest) is deterministic:

- `engagement` → keep the **maximum** (it's a metric that grows over time).
- `title`, `author`, `published_at` → prefer the existing non-null value.
- `content` → keep the **longer/richer** version.

On the seed file this turns **15 input records into 13 stored mentions**.

---

## Idempotency

Two layers:

1. **In-batch** (`dedupeBatch`) — same-key rows in one payload are merged in
   memory before the write. This also avoids Postgres' "ON CONFLICT cannot
   update the same row twice" error.
2. **Cross-request** — a single `INSERT ... ON CONFLICT (dedup_key) DO UPDATE`.
   Re-posting the same file updates existing rows in place and inserts nothing
   new. The response reports `inserted` vs `updated` (via the `xmax = 0` trick).

---

## Search: sort order & pagination

- Sort order is **`published_at DESC NULLS LAST, id DESC`**. The `id` tie-breaker
  makes the order *total and stable*, so `LIMIT/OFFSET` pagination never skips or
  repeats a row when timestamps collide or are null.
- Pagination is `limit` (default 20, max 100) + `offset`. The response includes
  `pagination.total` so a client can render page controls.
- `q` uses PostgreSQL full-text search (`plainto_tsquery`) against the GIN index —
  stemmed word matching, not substring. Trade-off noted below.

---

## Assumptions I made

- **Naive datetimes** (`"2026-08-10 08:20:00"`, no timezone) are treated as UTC.
  A production system would confirm the pipeline's actual timezone.
- **`DD/MM/YYYY`** is read day-first (Malaysian convention), so `11/08/2026` is
  11 August.
- The integer `1786435200` in `published_at` is a **unix epoch in seconds**.
- `source` filtering matches the canonical name case-insensitively.
- Rows with no `published_at` are excluded from `group_by=day` (they have no
  position on a time axis) but still appear in `group_by=source` and in search.

---

## Trade-offs I knowingly accepted

- **Store cleaned content only**, not the original HTML. Simpler and safer to
  serve; the cost is losing the raw source. A production system would keep both.
- **Full-text search over ILIKE.** FTS is the right tool and uses the index, but
  it won't match partial words (`ringg` won't hit `ringgit`). ILIKE would, at the
  cost of no index and different semantics.
- **`OFFSET` pagination**, not keyset/cursor. Fine at this data size; keyset would
  scale better for deep pages.
- **`GREATEST(engagement)` on merge** assumes engagement only grows. If a source
  ever corrects a number downward, we'd keep the stale higher value.
- **URL-only dedup.** Clean and defensible, but it won't catch the same story
  syndicated under two different URLs. That's a conscious choice, not an oversight.

---

## Time spent

Around 3 hours, in a single session.

---

## With another week, I would…

- Add **keyset (cursor) pagination** alongside offset for stable deep paging.
- Keep **raw content + raw source** columns for audit, cleaning into derived
  fields, so no information is lost at ingest.
- Add an integration test that runs ingest twice against a throwaway database and
  asserts the row count is unchanged (idempotency end-to-end, not just unit-level).
- Make the **duplicate rule pluggable** (URL-only vs URL+near-title) behind a
  config flag, since the right answer depends on the analyst's needs.
- Add basic **request validation** (e.g. zod) and structured logging.
