import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAnswer, escapeHtml, matchesKeyword, normalizeText, splitSentences, stem } from '../src/lib/text.js';

test('escapeHtml neutralizes markup and quotes', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
});

test('normalizeText unifies hyphens, slashes, case and keeps decimals', () => {
  assert.equal(normalizeText('Read-Heavy pub/sub'), 'read heavy pub sub');
  assert.equal(normalizeText('99.9% uptime.'), '99.9 uptime');
  assert.equal(normalizeText("don't"), 'dont');
});

test('stem handles plurals and -ing forms', () => {
  assert.equal(stem('replicas'), 'replica');
  assert.equal(stem('sharding'), 'shard');
  assert.equal(stem('queries'), 'query');
  assert.equal(stem('class'), 'class');
});

test('keywords match phrases, plurals and synonyms', () => {
  assert.ok(matchesKeyword('Reads dominate, it is read heavy', 'read-heavy'));
  assert.ok(matchesKeyword('add more replicas', 'replica'));
  assert.ok(matchesKeyword('store it in Redis', ['cache', 'redis', 'memcached']));
  assert.ok(!matchesKeyword('idempotency keys', 'id'), 'single tokens do not match inside other words');
});

test('analyzeAnswer reports hits, misses and coverage', () => {
  const r = analyzeAnswer('Use a CDN and a cache with TTL', ['cdn', ['cache', 'redis'], 'sharding', 'TTL']);
  assert.deepEqual(r.hits, ['cdn', 'cache', 'TTL']);
  assert.deepEqual(r.missing, ['sharding']);
  assert.equal(r.coverage, 0.75);
  assert.equal(analyzeAnswer('', []).coverage, 0);
});

test('splitSentences keeps abbreviations and decimals intact', () => {
  assert.deepEqual(splitSentences('Use a cache, e.g. Redis. It serves 99.9% of reads. Done!'), [
    'Use a cache, e.g. Redis.',
    'It serves 99.9% of reads.',
    'Done!',
  ]);
});
