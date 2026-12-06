import { Router } from 'express';
import { asyncHandler } from '../utils/errors.js';
import { parseId } from '../utils/validate.js';
import { send } from '../utils/respond.js';
import { getDevice, getLatest, getUpcoming } from '../services/catalog.js';

const router = Router();

// GET /api/device/:deviceId
router.get(
  '/device/:deviceId',
  asyncHandler(async (req, res) => send(res, await getDevice(parseId(req.params.deviceId, 'device id')))),
);

// GET /api/latest
router.get(
  '/latest',
  asyncHandler(async (_req, res) => send(res, await getLatest())),
);

// GET /api/upcoming
router.get(
  '/upcoming',
  asyncHandler(async (_req, res) => send(res, await getUpcoming())),
);

export default router;
