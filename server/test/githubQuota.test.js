import test from 'node:test';
import assert from 'node:assert/strict';
import { coreReading, quotaTracker, trackInstallation } from '../src/services/githubQuota.js';

const clock = 1750000000000;
const sample = (remaining = 817, reset = clock + 3600000) => ({
  data: { resources: { core: { limit: 1000, remaining, reset: reset / 1000 } } },
});
const headers = {
  'x-ratelimit-resource': 'core',
  'x-ratelimit-limit': '1000',
  'x-ratelimit-remaining': '0',
  'x-ratelimit-used': '1000',
  'x-ratelimit-reset': String(clock / 1000 + 3600),
};

test('uses authoritative REST core headers, including zero, not search or GraphQL', () => {
  assert.deepEqual(coreReading({ ...sample(), headers }, clock), {
    remaining: 0,
    used: 1000,
    limit: 1000,
    checkedAt: clock,
    resetAt: clock + 3600000,
  });
  assert.equal(coreReading({ headers: { ...headers, 'x-ratelimit-resource': 'search' } }, clock), null);
  assert.equal(coreReading(sample(1001), clock), null);
  assert.equal(coreReading(sample(100, clock - 1), clock), null);
});
function provider(read) {
  return async (id) =>
    !id
      ? {
          installations: [
            { id: 1, account: { login: 'a' } },
            { id: 2, account: { login: 'b' } },
          ],
        }
      : { app: { rest: { rateLimit: { get: () => read(id) } } } };
}
test('coalesces concurrent clients and avoids probing installations with recent activity', async () => {
  const tracker = quotaTracker({ now: () => clock });
  const reads = [];
  tracker.observe(1, sample(111));
  tracker.observe(1, sample(999));
  const source = provider((id) => {
    reads.push(id);
    return sample(0);
  });
  const [a, b] = await Promise.all([tracker.snapshot(source), tracker.snapshot(source)]);
  assert.equal(a, b);
  assert.deepEqual(
    a.map((r) => r.remaining),
    [111, 0]
  );
  await tracker.snapshot(source);
  assert.deepEqual(reads, [2]);
});
test('isolates failures, retires expired samples and accepts increases only on reset', async () => {
  let now = clock;
  const tracker = quotaTracker({ now: () => now });
  const source = provider((id) => {
    if (id === 1) throw new Error('private detail');
    return sample(84, now + 3600000);
  });
  tracker.observe(1, sample(24, clock + 90000));
  now += 70000;
  const [a, b] = await tracker.snapshot(source);
  assert.equal(a.stale, true);
  assert.equal(b.remaining, 84);
  now += 22000;
  assert.deepEqual((await tracker.snapshot(source))[0], { id: 1, login: 'a', unavailable: true });
  tracker.observe(1, sample(990, now + 3600000));
  tracker.observe(1, sample(2, now + 1000));
  assert.equal((await tracker.snapshot(source))[0].remaining, 990);
});
test('captures installation responses and rate-limit errors without swallowing them or counting App JWT calls', () => {
  const observed = [],
    listeners = {};
  trackInstallation(
    {
      hook: {
        after: (k, fn) => {
          listeners.after = fn;
        },
        error: (k, fn) => {
          listeners.error = fn;
        },
      },
    },
    4,
    { observe: (id, r) => observed.push([id, r.headers]) }
  );
  listeners.after({ headers }, { url: '/app/installations/4' });
  listeners.after({ headers }, { url: '/repos/{owner}/{repo}/actions/runs' });
  const error = Object.assign(new Error('limited'), { response: { headers } });
  assert.throws(
    () => listeners.error(error, { url: 'https://api.github.com/orgs/one/actions/runners' }),
    /limited/
  );
  assert.deepEqual(observed, [
    [4, headers],
    [4, headers],
  ]);
});
