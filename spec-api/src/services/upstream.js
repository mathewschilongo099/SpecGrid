import { assertAllowed } from './robots.js';
import { get } from './http.js';

/** Fetch one upstream page: robots.txt check, then the queued, rate-limited request. */
export async function fetchHtml(url) {
  await assertAllowed(url);
  return get(url);
}
