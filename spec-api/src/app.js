import { createRequire } from 'node:module';
import express from 'express';
import { config } from './config.js';
import { ApiError, errorMiddleware, notFound } from './utils/errors.js';
import { cache } from './services/cache.js';
import brandsRouter from './routes/brands.js';
import searchRouter from './routes/search.js';
import devicesRouter from './routes/devices.js';

const { version } = createRequire(import.meta.url)('../package.json');

const app = express();
app.disable('x-powered-by');

// Read-only API: GET/HEAD only, open CORS so any front end (including SpecGrid) can call it.
app.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next(new ApiError(405, 'method_not_allowed', 'This API is read-only. Use GET.'));
  }
  return next();
});

app.get('/', (_req, res) => {
  res.json({
    name: 'specgrid-api',
    version,
    endpoints: [
      'GET /api/brands',
      'GET /api/brands/:brandId?page=1',
      'GET /api/search?q=:query&page=1&status=available|upcoming|rumored',
      'GET /api/device/:deviceId',
      'GET /api/latest',
      'GET /api/upcoming',
      'GET /api/health',
    ],
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', upstream: config.upstreamBaseUrl, cache: cache.stats() });
});

app.use('/api/brands', brandsRouter);
app.use('/api/search', searchRouter);
app.use('/api', devicesRouter);

app.use(notFound);
app.use(errorMiddleware);

export default app;
