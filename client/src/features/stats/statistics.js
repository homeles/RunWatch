import { isFailed, percent, statusKey } from '../../common/utils/runs';

const fields = [
  'totalRuns',
  'successfulRuns',
  'failedRuns',
  'startupFailures',
  'skippedRuns',
  'cancelledRuns',
  'activeRuns',
];
const emptyCounts = () => Object.fromEntries(fields.map((field) => [field, 0]));
const ownerOf = (repo) => repo.split('/')[0];
const inOrg = (repo, org) => repo && (!org || ownerOf(repo).toLowerCase() === org.toLowerCase());

export function summarizeStats(repoStats = [], org = '') {
  const repos = repoStats.filter((repo) => inOrg(repo._id, org));
  const totals = emptyCounts();
  const groups = new Map();
  for (const repo of repos) {
    const name = ownerOf(repo._id);
    const key = name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name, ...emptyCounts() });
    const group = groups.get(key);
    for (const field of fields) {
      // failedRuns already includes startup failures and timeouts.
      const count = repo[field] ?? 0;
      totals[field] += count;
      group[field] += count;
    }
  }
  const organizations = [...groups.values()].sort((a, b) => b.totalRuns - a.totalRuns);
  return { repos, organizations, totals };
}

export function passRate({ successfulRuns, failedRuns }) {
  const total = successfulRuns + failedRuns;
  return total ? successfulRuns / total : null;
}

export function sortRepositories(repos, sort) {
  return [...repos].sort((a, b) => {
    let order = 0;
    if (sort === 'failed') order = b.failedRuns - a.failedRuns;
    if (sort === 'total') order = b.totalRuns - a.totalRuns;
    // Put repositories without completed outcomes after even a 100% pass rate.
    if (sort === 'rate') order = (passRate(a) ?? 2) - (passRate(b) ?? 2);
    if (sort === 'name') order = a._id.split('/').pop().localeCompare(b._id.split('/').pop());
    return order || a._id.localeCompare(b._id);
  });
}

// Fill missing UTC dates (including today) without shifting the window back to the last run.
export function dailyOutcomes(data, org, days, now = Date.now()) {
  const length = data.daily && days !== 7 ? 14 : 7;
  const series = new Map();
  for (let i = length - 1; i >= 0; i--) {
    const date = new Date(now - i * 86400000).toISOString().slice(0, 10);
    series.set(date, { date, passed: 0, failed: 0 });
  }
  if (data.daily) {
    for (const entry of data.daily) {
      const day = series.get(entry.date);
      if (!day || !inOrg(entry.repo, org)) continue;
      day.passed += entry.passed;
      day.failed += entry.failed;
    }
  } else {
    // Older servers return only the last week as individual workflow documents.
    for (const { repository, run } of data.recentRuns ?? []) {
      if (!inOrg(repository?.fullName, org)) continue;
      const created = Date.parse(run?.created_at);
      if (!Number.isFinite(created)) continue;
      const day = series.get(new Date(created).toISOString().slice(0, 10));
      if (!day) continue;
      if (statusKey(run) === 'success') day.passed++;
      if (isFailed(run)) day.failed++;
    }
  }
  return [...series.values()];
}

function csvCell(value) {
  let text = String(value ?? '');
  // Quoting alone doesn't prevent spreadsheet formulas in imported text cells.
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function statisticsCsv(repos, legacy = false) {
  const header = [
    'Repository',
    'Organization',
    legacy ? 'Reported runs' : 'Stored runs',
    'Passed',
    'Failed',
    'Pass rate',
    'Startup failures',
    'Skipped',
    'Cancelled',
    'Active',
  ];
  const rows = repos.map((repo) => {
    const outcomes = repo.successfulRuns + repo.failedRuns;
    return [
      repo._id,
      ownerOf(repo._id),
      repo.totalRuns,
      repo.successfulRuns,
      repo.failedRuns,
      outcomes ? percent(repo.successfulRuns, outcomes) : '',
      repo.startupFailures,
      repo.skippedRuns,
      repo.cancelledRuns,
      repo.activeRuns,
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
