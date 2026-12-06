// Vercel serverless entry. Vercel treats the default export as a request handler; Express apps are handlers.
import app from '../src/app.js';

export default app;
