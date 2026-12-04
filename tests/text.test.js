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
  assert.equal(normalizeText('300K reads, 10GB, 4.6K/s'), '300 k reads 10 gb 4.6 k s');
  assert.equal(normalizeText('p99 on S3'), 'p99 on s3', 'a letter before digits is left alone');
});

test('numbers written against their unit match spaced keywords', () => {
  assert.ok(matchesKeyword('about 300K timeline reads per second', ['300 k', '300,000']));
  assert.ok(matchesKeyword('roughly 80GB of memory', '80 gb'));
  assert.ok(matchesKeyword('use 2PC here', '2pc'));
});

test('stem handles plurals and -ing forms', () => {
  assert.equal(stem('replicas'), 'replica');
  assert.equal(stem('sharding'), 'shard');
  assert.equal(stem('queries'), 'query');
  assert.equal(stem('class'), 'class');
});

test('stem gives -ed, -ing and plural forms of e-final words one stem', () => {
  for (const group of [
    ['release', 'released', 'releases', 'releasing'],
    ['charge', 'charged', 'charges', 'charging'],
    ['cache', 'cached', 'caches', 'caching'],
    ['queue', 'queued', 'queues', 'queuing'],
    ['retry', 'retried', 'retries'],
  ]) {
    assert.equal(new Set(group.map(stem)).size, 1, group.join(', '));
  }
  assert.ok(matchesKeyword('the hold is released after ten minutes', ['release', 'expire']));
  assert.ok(matchesKeyword('failed charges are retried with backoff', ['retry', 'retries']));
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
