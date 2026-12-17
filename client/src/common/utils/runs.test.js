import {
  durationMs,
  formatMs,
  isActive,
  isFailed,
  percent,
  statusInfo,
  statusKey,
  githubRunUrl,
  historyPath,
  relativeTime,
} from './runs';

const created_at = '2026-06-01T00:00:00Z';
const updated_at = '2026-08-01T22:00:00Z';
const run = { id: 12, status: 'completed', conclusion: 'failure', created_at, updated_at };

test('a completed workflow ends at its last completed job rather than a later metadata update', () => {
  const jobs = [{ completed_at: '2026-06-01T00:04:08Z' }, { completed_at: '2026-06-01T00:00:40Z' }, {}];
  expect(formatMs(durationMs({ run, jobs }))).toBe('4m 08s');
  expect(durationMs({ run, lastJobAt: jobs[0].completed_at })).toBe(248000);
  expect(durationMs({ run: { ...run, created_at: 'invalid' } })).toBeNull();
  expect(durationMs({ run: { ...run, updated_at: '2026-05-30' } })).toBeNull();
  expect(formatMs(null)).toBe('—');
});
test('a months-late metadata edit without jobs is not a workflow duration', () => {
  expect(durationMs({ run, jobs: [] })).toBeNull();
  expect(durationMs({ run: { ...run, updated_at: '2026-06-01T00:01:00Z' } })).toBe(60000);
});
test('a terminal conclusion survives a late job; a fresh attempt uses the live clock', () => {
  expect(statusKey({ ...run, status: 'in_progress' })).toBe('failure');
  const active = { ...run, status: 'in_progress', conclusion: null };
  expect(isActive(active)).toBe(true);
  expect(statusKey(active)).toBe('in_progress');
  expect(durationMs({ run: active }, Date.parse(created_at) + 2222)).toBe(2222);
  expect(relativeTime(created_at, Date.parse(created_at) + 63000)).toBe('1m ago');
});
test('do not present neutral states, unknown results or empty samples as failures', () => {
  expect(['skipped', 'neutral', 'cancelled', 'waiting', 'stale', 'unknown'].some(isFailed)).toBe(false);
  expect(['timed_out', 'failure', 'startup_failure'].every(isFailed)).toBe(true);
  expect(statusInfo({ status: 'completed', conclusion: null })[0]).toBe('Unknown');
  expect(percent(0, 0)).toBe('—');
  expect(percent(9, 61)).toBe('14.8%');
});
test('deep links preserve workflow names and use the repository when API URLs are absent', () => {
  expect(historyPath('acme/site', 'CI / test #1')).toBe(
    '/workflow-history/acme%2Fsite/CI%20%2F%20test%20%231'
  );
  expect(githubRunUrl({ repository: { fullName: 'acme/site' }, run })).toBe(
    'https://github.com/acme/site/actions/runs/12'
  );
});
