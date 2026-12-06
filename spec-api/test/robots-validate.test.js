import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRobots, pickGroup, isAllowed } from '../src/services/robots.js';
import { parseId, parsePage, parseSearchQuery, parseStatusFilter } from '../src/utils/validate.js';

test('robots.txt: fixture rules and crawl-delay', () => {
  const text = readFileSync(new URL('./fixtures/robots.txt', import.meta.url), 'utf8');
  const group = pickGroup(parseRobots(text), 'SpecGridBot');
  assert.equal(group.crawlDelay, 1);
  assert.equal(isAllowed(group, '/devices/aurora_x1-101.html'), true);
  assert.equal(isAllowed(group, '/private/secret.html'), false);
});

test('robots.txt: a group naming our bot beats "*", and Allow can reopen a path', () => {
  const text = [
    'User-agent: *',
    'Disallow: /',
    '',
    'User-agent: SpecGridBot',
    'Disallow: /admin/',
    'Allow: /admin/public/',
  ].join('\n');
  const group = pickGroup(parseRobots(text), 'SpecGridBot');
  assert.equal(isAllowed(group, '/devices/x.html'), true);
  assert.equal(isAllowed(group, '/admin/users'), false);
  assert.equal(isAllowed(group, '/admin/public/faq'), true);
  assert.equal(isAllowed(pickGroup(parseRobots(text), 'OtherBot'), '/devices/x.html'), false);
});

test('robots.txt: no rules means everything is allowed', () => {
  assert.equal(isAllowed(pickGroup(parseRobots(''), 'SpecGridBot'), '/anything'), true);
});

test('validate: ids cannot smuggle path segments into upstream URLs', () => {
  assert.equal(parseId('samsung_galaxy_s24-12773'), 'samsung_galaxy_s24-12773');
  for (const bad of ['../etc/passwd', 'a/b', '.hidden', '', 'x'.repeat(200), 'a b']) {
    assert.throws(() => parseId(bad), (e) => e.status === 400 && e.code === 'invalid_id');
  }
});

test('validate: page, query and status', () => {
  assert.equal(parsePage(undefined), 1);
  assert.equal(parsePage('3'), 3);
  assert.throws(() => parsePage('0'), (e) => e.code === 'invalid_page');
  assert.throws(() => parsePage('abc'), (e) => e.code === 'invalid_page');
  assert.equal(parseSearchQuery('  aurora   x1 '), 'aurora x1');
  assert.throws(() => parseSearchQuery('a'), (e) => e.code === 'invalid_query');
  assert.throws(() => parseSearchQuery(undefined), (e) => e.code === 'invalid_query');
  assert.equal(parseStatusFilter('upcoming'), 'Coming soon');
  assert.equal(parseStatusFilter(undefined), null);
  assert.throws(() => parseStatusFilter('nope'), (e) => e.code === 'invalid_status');
});
