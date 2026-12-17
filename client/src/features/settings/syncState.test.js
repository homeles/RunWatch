import { previousSync, syncSummary, withProgress } from './syncState';

const organization = { id: 2, name: 'example' };
const installation = { id: '2', account: { login: 'example' } };

test('review uses the latest finished sync for the selected installation, not the first row', () => {
  const last = {
    organization,
    status: 'completed',
    results: { totalRepositories: 70, repositories: 12, runs: 0, errors: [{ type: 'run' }] },
  };
  const history = [
    { organization: { id: 1, name: 'other' }, status: 'completed' },
    { organization, status: 'paused' },
    last,
  ];
  expect(previousSync(history, installation)).toBe(last);
  expect(previousSync(history, { id: 3, account: { login: 'elsewhere' } })).toBeUndefined();
  expect(syncSummary(last)).toMatchObject({ total: 70, repos: 12, runs: 0, errors: [{ type: 'run' }] });
});

test('live details use zero-based stored indices and keep the active record identity and counts', () => {
  const active = { _id: 'abc', organization, status: 'in_progress', results: { totalRepositories: 70 } };
  const live = withProgress(active, {
    progress: 25,
    currentRepo: 'repo',
    currentWorkflow: 'test',
    details: { currentRepoIndex: 4, currentWorkflowIndex: 1, processedRuns: 8 },
  });
  expect(live._id).toBe('abc');
  expect(syncSummary(live)).toMatchObject({
    progress: { current: 25, repoIndex: 3, workflowIndex: 0 },
    total: 70,
    runs: 8,
  });
  expect(active.results.progress).toBeUndefined();
  expect(syncSummary({ status: 'interrupted', results: { lastProgress: live.results.progress } }).runs).toBe(
    8
  );
});
