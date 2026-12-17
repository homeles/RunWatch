import {
  filterWorkflows,
  outcomes,
  pageOf,
  repositoryRuns,
  runMetrics,
  workflowRows,
} from './repositoryData';

function item(id, name, conclusion, day = id) {
  const time = Date.UTC(2026, 0, day);
  return {
    workflow: { name, path: `.github/workflows/${name}.yml` },
    run: {
      id,
      status: 'completed',
      conclusion,
      created_at: new Date(time).toISOString(),
      updated_at: new Date(time + id * 1000).toISOString(),
    },
  };
}

test('metadata-only workflows stay visible without contributing phantom runs', () => {
  const failure = item(3, 'Build', 'failure', 1);
  failure.jobs = [{ steps: [{ name: 'Compile', conclusion: 'failure' }] }];
  const latest = item(2, 'Build', 'success');
  const records = [{ workflow: { name: 'Deploy' } }, failure, latest];
  const runs = repositoryRuns(records);
  expect(runs).toEqual([latest, failure]);
  const rows = workflowRows(runs, [{ name: 'Deploy' }, { name: 'Build' }]);
  expect(rows[0]).toMatchObject({ name: 'Deploy', items: [], decided: 0 });
  expect(rows[1]).toMatchObject({ name: 'Build', latest, failure, step: 'Compile', passed: 1, failed: 1 });
});

test('pass rate uses only successful and failed outcomes, including timeouts and startup failures', () => {
  const runs = ['success', 'failure', 'timed_out', 'startup_failure', 'skipped', 'cancelled', 'neutral'].map(
    (status, i) => item(i + 1, 'CI', status)
  );
  runs.push({ run: { status: 'in_progress', conclusion: null } });
  expect(outcomes(runs)).toEqual({ passed: 1, failed: 3, decided: 4 });
  // A late job event can regress status after a run already has a terminal conclusion.
  runs.push({ run: { status: 'in_progress', conclusion: 'failure' } });
  expect(outcomes(runs)).toEqual({ passed: 1, failed: 4, decided: 5 });
  expect(outcomes([]).decided).toBe(0);
});

test('sort orders and filters apply to the latest execution, not an earlier failure', () => {
  const rows = workflowRows(
    repositoryRuns([item(2, 'Build', 'success'), item(1, 'Build', 'failure'), item(3, 'Test', 'timed_out')])
  );
  expect(filterWorkflows(rows, {})[0].name).toBe('Test');
  expect(filterWorkflows(rows, { sort: 'runs' })[0].name).toBe('Build');
  expect(filterWorkflows(rows, { sort: 'rate' })[0].name).toBe('Test');
  expect(filterWorkflows(rows, { query: 'uild.YML', status: 'success' })).toHaveLength(1);
  expect(filterWorkflows(rows, { status: 'failure' }).map((row) => row.name)).toEqual(['Test']);
});

test('retained duration and trend metrics exclude cancelled runs and require both comparison weeks', () => {
  const now = Date.UTC(2026, 0, 15);
  const runs = [item(4, 'CI', 'failure', 4), item(6, 'CI', 'success', 12), item(12, 'CI', 'cancelled', 13)];
  expect(runMetrics(runs, now)).toEqual({ average: 5000, p95: 6000, trend: 'Improving' });
  expect(runMetrics([], now)).toEqual({ average: null, p95: null, trend: '—' });
});

test('the last page is clamped when a deletion or filter removes its last entry', () => {
  expect(pageOf([1, 2, 3, 4, 5], '3', 2)).toEqual({ page: 3, visible: [5] });
  expect(pageOf([1, 2, 3, 4], '3', 2)).toEqual({ page: 2, visible: [3, 4] });
  expect(pageOf([], '-1', 2)).toEqual({ page: 1, visible: [] });
});
