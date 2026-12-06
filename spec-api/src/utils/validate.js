import { ApiError } from './errors.js';

// IDs end up inside upstream URL paths, so only plain slug characters are allowed.
const ID_RE = /^[a-z0-9][a-z0-9_.-]{0,120}$/i;

export function parseId(value, label = 'id') {
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    throw new ApiError(400, 'invalid_id', `Invalid ${label}.`);
  }
  return value;
}

export function parsePage(value) {
  if (value === undefined) return 1;
  const n = Number.parseInt(String(value), 10);
  if (!Number.isInteger(n) || n < 1 || n > 500) {
    throw new ApiError(400, 'invalid_page', '"page" must be a whole number between 1 and 500.');
  }
  return n;
}

export function parseSearchQuery(value) {
  const q = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (q.length < 2 || q.length > 80) {
    throw new ApiError(400, 'invalid_query', 'Query "q" must be between 2 and 80 characters.');
  }
  return q;
}

const STATUS_FILTERS = {
  available: 'Available',
  upcoming: 'Coming soon',
  'coming soon': 'Coming soon',
  'coming-soon': 'Coming soon',
  rumored: 'Rumored',
  discontinued: 'Discontinued',
};

/** Optional ?status= filter. Returns the canonical status or null when not given. */
export function parseStatusFilter(value) {
  if (value === undefined || value === '') return null;
  const found = STATUS_FILTERS[String(value).toLowerCase()];
  if (!found) {
    throw new ApiError(400, 'invalid_status', `"status" must be one of: ${Object.keys(STATUS_FILTERS).join(', ')}.`);
  }
  return found;
}
