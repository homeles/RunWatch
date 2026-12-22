import { groupDemoRuns, jobTotals } from './board';
vi.mock('../../api/apiService', () => ({ default: {} }));
const doc = (id, repo, conclusion) => ({
  repository: { fullName: repo },
  workflow: { name: 'CI (unit)' },
  run: { id, created_at: new Date(id * 1000).toISOString(), status: 'completed', conclusion },
});
const items = [
  ...Array.from({ length: 12 }, (_, i) => doc(i + 1, 'acme/ui', i === 11 ? 'success' : 'failure')),
  doc(21, 'beta/api', 'failure'),
];
const params = { page: 1, pageSize: 1, org: '', status: 'all', search: '' };
test('one row per workflow, newest ten only, and filter on the latest result', () => {
  const page = groupDemoRuns(items, { ...params, sort: 'name' });
  expect(page.counts).toEqual({ all: 2, success: 1, failure: 1 });
  expect(page.pagination.totalPages).toBe(2);
  expect(page.repositories[0].workflows[0].runs.map((x) => x.run.id)).toEqual([
    12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
  ]);
  expect(groupDemoRuns(items, { ...params, status: 'failure' }).repositories.map((r) => r.fullName)).toEqual([
    'beta/api',
  ]);
});
test('org, literal workflow search and pins combine, without hiding organization options', () => {
  const page = groupDemoRuns(items, { ...params, org: 'acme', search: '(unit)', pinned: 'beta/api' });
  expect(page.repositories).toEqual([]);
  expect(page.organizations).toEqual(['acme', 'beta']);
  expect(groupDemoRuns(items, { ...params, search: '(unit)', pinned: 'acme/ui' }).repositories).toHaveLength(
    1
  );
});
test('job totals are org-scoped and never count empty records', () => {
  const data = { acme: { inProgress: 7, queued: 1 }, beta: { queued: 2 } };
  expect(jobTotals(data, '')).toEqual({ running: 7, queued: 3 });
  expect(jobTotals(data, 'beta')).toEqual({ running: 0, queued: 2 });
  expect(jobTotals(null, 'beta')).toBeNull();
});

test('a new run in the last alphabetical repo reaches page one even when the page holds one card', () => {
  expect(groupDemoRuns(items, params).repositories[0].fullName).toBe('beta/api');
  expect(groupDemoRuns(items, { ...params, page: 2 }).repositories[0].fullName).toBe('acme/ui');
  expect(groupDemoRuns(items, { ...params, sort: 'name' }).repositories[0].fullName).toBe('acme/ui');
});
