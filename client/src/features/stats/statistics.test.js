import { dailyOutcomes, passRate, sortRepositories, statisticsCsv, summarizeStats } from './statistics';

const repos = [
  {
    _id: 'one/a',
    totalRuns: 10,
    successfulRuns: 3,
    failedRuns: 1,
    startupFailures: 1,
    activeRuns: 2,
    skippedRuns: 4,
  },
  { _id: 'one/b', totalRuns: 6, successfulRuns: 2, failedRuns: 3, cancelledRuns: 1 },
  { _id: 'two/c', totalRuns: 12, successfulRuns: 0, failedRuns: 0, skippedRuns: 12 },
];
const now = Date.parse('2025-01-02T00:01:00Z');

test('derives scoped totals from repositories without double-counting startup failures', () => {
  const { organizations, totals } = summarizeStats(repos, 'ONE');
  expect(organizations).toEqual([{ name: 'one', ...totals }]);
  expect(totals).toEqual({
    totalRuns: 16,
    successfulRuns: 5,
    failedRuns: 4,
    startupFailures: 1,
    activeRuns: 2,
    skippedRuns: 4,
    cancelledRuns: 1,
  });
  expect(passRate(totals)).toBeCloseTo(5 / 9);
  expect(passRate(repos[2])).toBeNull();
  expect(summarizeStats(repos, 'missing').repos).toHaveLength(0);
});

test('combines only matching organizations within the UTC day window, filling gaps', () => {
  const data = {
    daily: [
      { repo: 'one/a', date: '2024-12-25', passed: 1, failed: 0 },
      { repo: 'one/a', date: '2024-12-31', passed: 4, failed: 1 },
      { repo: 'one/b', date: '2024-12-31', passed: 2, failed: 1 },
      { repo: 'one-more/c', date: '2024-12-31', passed: 12, failed: 0 },
    ],
  };
  const days = dailyOutcomes(data, 'One', 7, now);
  expect(days).toHaveLength(7);
  expect(days[0].date).toBe('2024-12-27');
  expect(days[4]).toEqual({ date: '2024-12-31', passed: 6, failed: 2 });
  expect(days[6]).toEqual({ date: '2025-01-02', passed: 0, failed: 0 });
  expect(dailyOutcomes(data, '', 0, now)[11].passed).toBe(18);
  expect(dailyOutcomes(data, '', 90, now)).toHaveLength(14);
});

test('legacy recent runs use UTC instead of the timestamp prefix and include exceptional failures', () => {
  const recentRuns = ['success', 'startup_failure', 'timed_out', 'skipped'].map((conclusion) => ({
    repository: { fullName: 'one/a' },
    run: { conclusion, created_at: '2025-01-01T20:00:00-04:00' },
  }));
  const days = dailyOutcomes({ recentRuns }, 'one', 0, now);
  expect(days).toHaveLength(7);
  expect(days[6]).toEqual({ date: '2025-01-02', passed: 1, failed: 2 });
});

test('sorts a copy by failures, runs or pass rate with unscored repositories last by rate', () => {
  expect(sortRepositories(repos, 'failed')).toEqual([repos[1], repos[0], repos[2]]);
  expect(sortRepositories(repos, 'total')).toEqual([repos[2], repos[0], repos[1]]);
  expect(sortRepositories(repos, 'rate')).toEqual([repos[1], repos[0], repos[2]]);
  const first = { ...repos[0], _id: 'two/aaa' };
  expect(sortRepositories([repos[1], first], 'name')).toEqual([first, repos[1]]);
  expect(repos[0]._id).toBe('one/a');
});

test('exports every row, quotes CSV delimiters and neutralizes spreadsheet formulas', () => {
  const rows = [...repos, { ...repos[0], _id: '=test/"x",\nnext' }, { ...repos[1], _id: ' @org/last' }];
  const csv = statisticsCsv(rows);
  expect(csv.split('\r\n')).toHaveLength(rows.length + 2);
  expect(csv).toContain('"one/a","one","10","3","1","75%"');
  expect(csv).toContain('"two/c","two","12","0","0",""');
  expect(csv).toContain(`"'=test/""x"",\nnext","'=test"`);
  expect(csv).toContain(`"' @org/last","' @org"`);
});
