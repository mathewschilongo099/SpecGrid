import { Router } from 'express';
import { asyncHandler } from '../utils/errors.js';
import { parsePage, parseSearchQuery, parseStatusFilter } from '../utils/validate.js';
import { send } from '../utils/respond.js';
import { search } from '../services/catalog.js';

const router = Router();

// GET /api/search?q=aurora&page=1&status=upcoming   (page and status are optional)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = parseSearchQuery(req.query.q);
    send(res, await search(q, parsePage(req.query.page), parseStatusFilter(req.query.status)));
  }),
);

export default router;
