import app from './app.js';
import { config } from './config.js';

app.listen(config.port, () => {
  console.log(`specgrid-api listening on http://localhost:${config.port}`);
  console.log(`Upstream: ${config.upstreamBaseUrl}  |  one request per ${config.minIntervalMs} ms  |  cache ${config.cacheTtlSeconds}s`);
});
