import { config } from '../config.js';
import example from './example.js';

const adapters = { example };

export const adapter = adapters[config.adapter];

if (!adapter) {
  throw new Error(`Unknown ADAPTER "${config.adapter}". Available: ${Object.keys(adapters).join(', ')}`);
}
