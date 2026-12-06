import { clean } from './text.js';

const MONTH_RE =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Maps free text such as "Available. Released 2024, March 15" to a release status.
 * @returns {'Available' | 'Coming soon' | 'Rumored' | 'Discontinued' | null}
 */
export function classifyStatus(text) {
  const t = clean(text).toLowerCase();
  if (!t) return null;
  if (/rumou?red/.test(t)) return 'Rumored';
  if (/coming soon|upcoming|exp(?:ected|\.)? release/.test(t)) return 'Coming soon';
  if (/discontinued/.test(t)) return 'Discontinued';
  if (/available|released/.test(t)) return 'Available';
  return null;
}

/**
 * Pulls a (possibly partial) date out of free text.
 * "2024, February 20" -> { raw, iso: "2024-02-20" }, "Q3 2025" -> { raw, iso: "2025" }.
 * Returns null for empty input and { raw, iso: null } when no year is present.
 */
export function parseLooseDate(text) {
  const raw = clean(text);
  if (!raw) return null;
  const yearMatch = raw.match(/\b(?:19|20)\d{2}\b/);
  if (!yearMatch) return { raw, iso: null };
  const year = yearMatch[0];
  const monthMatch = raw.match(MONTH_RE);
  if (!monthMatch) return { raw, iso: year };
  const month = String(MONTH_KEYS.indexOf(monthMatch[1].slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
  const rest = raw.replace(year, ' ').replace(MONTH_RE, ' ');
  const dayMatch = rest.match(/\b(0?[1-9]|[12]\d|3[01])\b/);
  const iso = dayMatch ? `${year}-${month}-${dayMatch[1].padStart(2, '0')}` : `${year}-${month}`;
  return { raw, iso };
}
