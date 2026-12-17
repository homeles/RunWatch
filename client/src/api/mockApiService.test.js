import api from './mockApiService';
import { groupDemoRuns } from '../features/dashboard/board';
import { prepareFleet } from '../features/runners/runnerFilters';
import { failureSignal } from '../features/workflows/historyData';

jest.mock('./apiService', () => ({}));

test('guide example links the newest CI failure to step 4 across the entire repository history', async () => {
  const { data } = await api.getWorkflowRuns();
  const board = groupDemoRuns(data, { page: 1, pageSize: 12, status: 'all', search: '' });
  expect(board.organizations).toHaveLength(3);
  expect(board.repositories).toHaveLength(6);
  expect(board.counts.failure).toBe(2);
  const repo = 'acme-cloud/web-platform';
  const history = (await api.getRepoWorkflowRuns(repo, 'CI')).data;
  expect(history[0].run.number).toBe(284);
  expect(failureSignal(history)).toMatchObject({ name: 'Run integration tests', count: 4 });
  expect(history[0].jobs[2].steps[3].conclusion).toBe('failure');
  expect((await api.getRepoWorkflowRuns(repo)).data.length).toBeGreaterThan(30);
  expect((await api.getJobMetrics())['acme-cloud'].inProgress).toBe(1);
});

test('runner group membership and policy links use the same keys as the inventory', async () => {
  const { runners, groups, hostedRunners } = prepareFleet(await api.getRunners());
  const group = groups.get('enterprise:acme:default');
  expect(group.organizations).toHaveLength(3);
  expect(group.selfHosted.map((x) => x.name)).toEqual(['macOS-build-01']);
  expect(group.access.find((x) => x.org === 'acme-mobile').repositories).toEqual(['acme-mobile/client']);
  expect(groups.get(hostedRunners[0].groupKey).hosted).toHaveLength(1);
  for (const runner of runners) expect(groups.has(runner.groupKey)).toBe(true);
  const run = await api.getWorkflowRunById(runners.find((x) => x.activeJob).activeJob.workflowRunId);
  expect(run.run.status).toBe('in_progress');
});

test('reports, API budgets and sync history use the active dashboard contract', async () => {
  const count = (data) => data.repoStats.reduce((n, x) => n + x.totalRuns, 0);
  const week = await api.getWorkflowStats(7);
  const month = await api.getWorkflowStats(30);
  expect(week.daily.length).toBeGreaterThan(0);
  expect(count(week)).toBeLessThan(count(month));
  expect(count(month)).toBeLessThan(count(await api.getWorkflowStats(90)));
  expect(count(await api.getWorkflowStats(0))).toBe((await api.getDatabaseStatus()).totalWorkflows);
  const installs = (await api.getOrganizations()).data;
  expect((await api.getRateLimits()).map((x) => x.login)).toEqual(installs.map((x) => x.account.login));
  const { results } = await api.syncGitHubData(installs[0].id, { maxWorkflowRuns: 10 });
  expect(results.runs).toBe(results.workflows * 10);
  expect((await api.getSyncHistory()).data[0].results).toEqual(results);
  expect(api.createDatabaseBackup).toBeUndefined();
  expect(api.restoreDatabaseBackup).toBeUndefined();
});
