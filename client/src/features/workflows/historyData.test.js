import { durationScale, failureSignal, filterRuns, median, workflowUrl } from './historyData';

function run(id, conclusion, ...names) {
  return {
    run: { id, number: id + 100, conclusion, head_branch: 'main', event: 'push', labels: ['linux'] },
    jobs: names.map((name) => ({ conclusion: 'failure', steps: [{ name, conclusion: 'failure' }] })),
  };
}

test('recurrence counts distinct runs and links the newest matching failure, not a later success', () => {
  const latest = run(3, 'failure', 'Other', ' Test ', 'Test');
  const items = [run(4, 'success', 'Test'), latest, run(2, 'timed_out', 'Test'), run(1, 'failure', 'Test')];
  expect(failureSignal(items)).toEqual({ name: 'Test', count: 3, item: latest });
  expect(failureSignal([run(1, 'failure', 'Test', 'Test')]).count).toBe(1);
});

test('ties favor the most recently observed step; missing steps never manufacture a pattern', () => {
  const latest = run(4, 'failure', 'Lint');
  expect(
    failureSignal([latest, run(3, 'failure', 'Test'), run(2, 'failure', 'Test'), run(1, 'failure', 'Lint')])
  ).toEqual({ name: 'Lint', count: 2, item: latest });
  const unknown = run(2, 'startup_failure');
  expect(failureSignal([unknown, run(1, 'failure')])).toEqual({ item: unknown, count: 1, name: undefined });
  expect(failureSignal([run(3, 'cancelled', 'Test'), run(2, 'success')])).toBeUndefined();
});

test('successful, skipped and unnamed steps are not recurring failures', () => {
  const item = run(2, 'failure', 'Compile', 'Unused', '  ');
  item.jobs[0].steps[0].conclusion = 'success';
  item.jobs[1].steps[0].conclusion = 'skipped';
  expect(failureSignal([item, run(1, 'failure', 'Compile', 'Unused')])).toEqual({
    item,
    name: undefined,
    count: 1,
  });
});

test('branch, status, event, run, label and failed step filters compose', () => {
  const timeout = run(1, 'timed_out', 'Compile');
  const other = run(3, 'failure', 'Compile');
  other.run.head_branch = 'feature/ui';
  const items = [other, run(2, 'success'), timeout];
  const scope = { branch: 'main', status: 'failure', event: 'push' };
  for (const query of ['compILE', '#101', 'Linux'])
    expect(filterRuns(items, { ...scope, query })).toEqual([timeout]);
  expect(filterRuns(items, { branch: 'feature/ui', status: 'timed_out' })).toEqual([]);
  expect(filterRuns(items, { event: 'schedule' })).toEqual([]);
});

test('chart uses the actual median and a positive scale covering subsecond and multi-hour runs', () => {
  expect(median([])).toBeNull();
  expect(median([30, 0, 10])).toBe(10);
  expect(median([100, 50, 10, 30])).toBe(40);
  for (const peak of [0, 100, 382000, 12 * 3600000]) expect(durationScale(peak).limit).toBeGreaterThan(peak);
  expect(durationScale(382000).ticks.map((tick) => tick.label)).toEqual(['0m', '2m', '4m', '6m']);
});

test('workflow links use an encoded filename or a scoped Actions search without a path', () => {
  expect(workflowUrl('org/site', 'Build', '.github/workflows/test suite.yml@refs/heads/main')).toBe(
    'https://github.com/org/site/actions/workflows/test%20suite.yml'
  );
  expect(new URL(workflowUrl('org/site', 'Build / QA #1')).searchParams.get('query')).toBe(
    'workflow:"Build / QA #1"'
  );
});
