import { Router } from 'express';
import { asyncHandler } from '../utils/errors.js';
import { parseId, parsePage } from '../utils/validate.js';
import { send } from '../utils/respond.js';
import { getBrands, getBrandDevices } from '../services/catalog.js';

const router = Router();

// GET /api/brands
router.get(
  '/',
  asyncHandler(async (_req, res) => send(res, await getBrands())),
);

// GET /api/brands/:brandId?page=1
router.get(
  '/:brandId',
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId, 'brand id');
    send(res, await getBrandDevices(brandId, parsePage(req.query.page)));
  }),
);

export default router;
