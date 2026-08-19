import { Router } from 'express';
import {
  normalizeMention,
  dedupeBatch,
  type RawMention,
} from '../normalize/dedup';
import { upsertMentions } from '../repo/mentions';

export const ingestRouter = Router();

// POST /internal/mentions/bulk
// Body: the JSON array from seed_mentions.json.
// Idempotent: posting the same file twice creates no new rows.
ingestRouter.post('/internal/mentions/bulk', async (req, res) => {
  try {
    const body = req.body;
    if (!Array.isArray(body)) {
      return res
        .status(400)
        .json({ error: 'Request body must be a JSON array of mentions.' });
    }

    const normalized = (body as RawMention[]).map(normalizeMention);
    const deduped = dedupeBatch(normalized);
    const { inserted, updated } = await upsertMentions(deduped);

    return res.status(200).json({
      received: body.length,
      unique_after_dedup: deduped.length,
      inserted,
      updated,
    });
  } catch (err) {
    console.error('ingest failed', err);
    return res.status(500).json({ error: 'Failed to ingest mentions.' });
  }
});
