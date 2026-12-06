/** An error that maps cleanly onto an HTTP response. */
export class ApiError extends Error {
  /**
   * @param {number} status HTTP status to return
   * @param {string} code short machine-readable code, e.g. "not_found"
   * @param {string} message human-readable explanation
   * @param {{ retryAfter?: number }} [extra]
   */
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfter = extra.retryAfter;
  }
}

/** Lets async route handlers throw; Express receives the rejection. */
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function notFound(req, _res, next) {
  next(new ApiError(404, 'route_not_found', `No route for ${req.method} ${req.path}`));
}

// eslint-disable-next-line no-unused-vars
export function errorMiddleware(err, _req, res, next) {
  if (res.headersSent) return next(err);
  const known = err instanceof ApiError;
  const status = known ? err.status : 500;
  if (!known) console.error('Unexpected error:', err);
  if (known && err.retryAfter) res.set('Retry-After', String(err.retryAfter));
  res.status(status).json({
    error: {
      status,
      code: known ? err.code : 'internal_error',
      message: known ? err.message : 'Something went wrong on our side.',
    },
  });
}
