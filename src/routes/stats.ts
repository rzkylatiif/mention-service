import { Router } from 'express';
import { statsBySource, statsByDay } from '../repo/mentions';

export const statsRouter = Router();

// GET /mentions/stats?group_by=source
// GET /mentions/stats?group_by=day
statsRouter.get('/mentions/stats', async (req, res) => {
  try {
    const groupBy = req.query.group_by;
    if (groupBy === 'source') {
      return res.json({ group_by: 'source', data: await statsBySource() });
    }
    if (groupBy === 'day') {
      return res.json({ group_by: 'day', data: await statsByDay() });
    }
    return res
      .status(400)
      .json({ error: 'group_by must be "source" or "day".' });
  } catch (err) {
    console.error('stats failed', err);
    return res.status(500).json({ error: 'Stats failed.' });
  }
});
