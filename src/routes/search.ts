import { Router } from 'express';
import { searchMentions } from '../repo/mentions';

export const searchRouter = Router();

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// GET /mentions?q=&source=&from=&to=&limit=&offset=
searchRouter.get('/mentions', async (req, res) => {
  try {
    const q = str(req.query.q);
    const source = str(req.query.source);

    const from = date(req.query.from);
    const to = date(req.query.to);
    if (req.query.from && !from) {
      return res.status(400).json({ error: 'Invalid "from" date.' });
    }
    if (req.query.to && !to) {
      return res.status(400).json({ error: 'Invalid "to" date.' });
    }

    const limit = clampInt(req.query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = clampInt(req.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);

    const { data, total } = await searchMentions({ q, source, from, to, limit, offset });
    return res.json({ data, pagination: { limit, offset, total } });
  } catch (err) {
    console.error('search failed', err);
    return res.status(500).json({ error: 'Search failed.' });
  }
});

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v : undefined;
}

function date(v: unknown): Date | undefined {
  if (typeof v !== 'string' || v.trim() === '') return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function clampInt(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), min), max);
}
