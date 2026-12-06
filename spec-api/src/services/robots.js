import { config, uaToken } from '../config.js';
import { ApiError } from '../utils/errors.js';
import { limiter, rawGet } from './http.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const cache = new Map(); // origin -> { group, at }

/** Parses robots.txt into groups: [{ agents, allow, disallow, crawlDelay }]. Wildcards inside paths are not supported. */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow') current.allow.push(value);
    else if (field === 'disallow') current.disallow.push(value);
    else if (field === 'crawl-delay') current.crawlDelay = Number(value) || null;
  }
  return groups;
}

/** The group naming our bot, otherwise the "*" group, otherwise null (everything allowed). */
export function pickGroup(groups, token) {
  const t = token.toLowerCase();
  return (
    groups.find((g) => g.agents.some((a) => a !== '*' && t.includes(a))) ??
    groups.find((g) => g.agents.includes('*')) ??
    null
  );
}

/** Longest matching rule wins; Allow wins a tie. */
export function isAllowed(group, path) {
  if (!group) return true;
  let best = { len: -1, allow: true };
  for (const p of group.disallow) if (p && path.startsWith(p) && p.length > best.len) best = { len: p.length, allow: false };
  for (const p of group.allow) if (p && path.startsWith(p) && p.length >= best.len) best = { len: p.length, allow: true };
  return best.allow;
}

async function groupFor(origin) {
  const hit = cache.get(origin);
  if (hit && Date.now() - hit.at < DAY_MS) return hit.group;
  let group = null;
  try {
    const res = await rawGet(`${origin}/robots.txt`);
    if (res.status === 200) group = pickGroup(parseRobots(res.text), uaToken);
  } catch {
    // robots.txt unreachable: treat as no restrictions, like most well-behaved crawlers.
  }
  cache.set(origin, { group, at: Date.now() });
  if (group?.crawlDelay) {
    limiter.updateSettings({ minTime: Math.max(config.minIntervalMs, group.crawlDelay * 1000) });
  }
  return group;
}

/** Throws 403 when the upstream site's robots.txt disallows fetching this URL. */
export async function assertAllowed(url) {
  if (!config.respectRobots) return;
  const { origin, pathname, search } = new URL(url);
  const group = await groupFor(origin);
  if (!isAllowed(group, pathname + search)) {
    throw new ApiError(403, 'blocked_by_robots', "The upstream site's robots.txt does not allow fetching this page.");
  }
}
