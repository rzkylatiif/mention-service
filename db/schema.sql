-- Schema for the media-monitoring "mentions" service.
-- Applied by `npm run migrate` (scripts/migrate.ts reads this file verbatim).
-- Single table by design: the dataset is one flat entity ("a mention"),
-- and every query we serve (search, filter, group-by) is against that entity.
-- No ORM: this file is the source of truth for the shape of the data.

CREATE TABLE IF NOT EXISTS mentions (
    id            BIGSERIAL   PRIMARY KEY,

    -- Deduplication key. Two records with the same dedup_key are the SAME
    -- mention. Derived from the canonical URL (see README + normalize/dedup.ts).
    -- The UNIQUE constraint is what makes ingest idempotent at the DB level.
    dedup_key     TEXT        NOT NULL UNIQUE,

    -- The upstream pipeline's id. Kept for traceability only. It is NOT a
    -- reliable dedup key -- the same article arrives under different
    -- external_ids in the seed data -- so it is intentionally not unique.
    external_id   TEXT,

    -- Canonical source name, e.g. "The Star". Raw spellings like "thestar",
    -- "The Star " and "TWITTER" are collapsed to this at ingest time so that
    -- `?source=` filtering and group_by=source counts are meaningful.
    source        TEXT        NOT NULL,

    title         TEXT,                       -- nullable: social posts have none
    content       TEXT,                       -- HTML-stripped, entity-decoded text
    url           TEXT,
    author        TEXT,

    -- Parsed from many input formats (ISO, "YYYY-MM-DD HH:MM:SS", unix epoch,
    -- DD/MM/YYYY). Nullable on purpose: some records genuinely have no date.
    published_at  TIMESTAMPTZ,

    -- Parsed to an integer: "1,204" -> 1204. Missing -> 0.
    engagement    INTEGER     NOT NULL DEFAULT 0,

    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Supports  GET /mentions?source=...  and  stats?group_by=source
CREATE INDEX IF NOT EXISTS idx_mentions_source ON mentions (source);

-- Supports  from/to date range  and  stats?group_by=day
CREATE INDEX IF NOT EXISTS idx_mentions_published_at ON mentions (published_at);

-- Supports  GET /mentions?q=...  (keyword search over title + content).
-- The search query MUST use this exact expression to hit the index.
CREATE INDEX IF NOT EXISTS idx_mentions_fts
    ON mentions
    USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, '')));
