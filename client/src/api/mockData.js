// Synthetic examples from the dashboard guide. Keep IDs stable so hash links survive reloads.
export const organizations = ['acme-cloud', 'acme-mobile', 'acme-platform'].map((login, index) => ({
  id: index + 1,
  account: { login, type: 'Organization' },
}));
const now = Date.now();
const repositories = [
  [
    'acme-cloud/web-platform',
    [
      ['CI', 'failure', 6],
      ['Deploy production', 'success', 24],
      ['E2E tests', 'in_progress', 1.5],
      ['CodeQL', 'success', 109],
    ],
  ],
  [
    'acme-platform/api-gateway',
    [
      ['Build and test', 'in_progress', 2],
      ['Deploy staging', 'failure', 21],
      ['Publish image', 'success', 68],
      ['Security scan', 'success', 117],
    ],
  ],
  [
    'acme-mobile/client',
    [
      ['iOS build', 'queued', 8],
      ['Android build', 'success', 29],
      ['Unit tests', 'in_progress', 3],
      ['Release', 'success', 162],
    ],
  ],
  [
    'acme-cloud/infra',
    [
      ['Plan', 'success', 18],
      ['Apply', 'skipped', 54],
      ['Drift detection', 'success', 125],
    ],
  ],
  [
    'acme-platform/billing',
    [
      ['CI', 'success', 12],
      ['Integration tests', 'queued', 9],
      ['Deploy', 'success', 74],
    ],
  ],
  [
    'acme-mobile/design-system',
    [
      ['Build package', 'success', 22],
      ['Visual tests', 'success', 46],
      ['Publish', 'success', 89],
    ],
  ],
];

function makeJobs(run, end, runner) {
  if (run.conclusion === 'skipped') return [];
  const start = Date.parse(run.created_at);
  const at = (fraction) => new Date(start + (end - start) * fraction).toISOString();
  return ['checkout', 'build', 'test', 'report'].map((name, j) => {
    const queued = run.status === 'queued' || (run.status === 'in_progress' && j === 3);
    const running = run.status === 'in_progress' && j === 2;
    const failed = run.conclusion === 'failure' && j === 2;
    const begin = [0.01, 0.18, 0.46, 0.88][j];
    const finish = [0.15, 0.45, 0.87, 1][j];
    const steps = [
      'Set up job',
      'Checkout',
      'Install packages',
      `Run ${name === 'test' ? 'integration tests' : name}`,
      'Publish results',
      'Complete job',
    ];
    const stepTime = (index) => at(begin + ((finish - begin) * index) / steps.length);
    return {
      id: run.id * 10 + j,
      name,
      status: queued ? 'queued' : running ? 'in_progress' : 'completed',
      conclusion: queued || running ? null : failed ? 'failure' : 'success',
      started_at: queued ? null : at(begin),
      completed_at: queued || running ? null : at(finish),
      runner_name: queued ? null : runner,
      labels: run.labels,
      steps: steps.map((step, i) => {
        const waiting = queued || (running && i > 3);
        const active = running && i === 3;
        return {
          number: i + 1,
          name: step,
          status: waiting ? 'queued' : active ? 'in_progress' : 'completed',
          conclusion: waiting || active ? null : failed && i === 3 ? 'failure' : 'success',
          started_at: waiting ? null : stepTime(i),
          completed_at: waiting || active ? null : stepTime(i + 1),
        };
      }),
    };
  });
}

function makeHistory(fullName, repoIndex, [name, latest, age], workflowIndex) {
  const [owner, repo] = fullName.split('/');
  const workflowId = repoIndex * 100 + workflowIndex + 1;
  const filename = name.toLowerCase().replaceAll(' ', '-');
  const runner = workflowId === 3 ? 'linux-ci-01' : 'GitHub-hosted';
  return Array.from({ length: 14 + ((repoIndex + workflowIndex) % 4) }, (_, i) => {
    const number = 284 + repoIndex * 17 + workflowIndex * 22 - i;
    const failure =
      workflowId === 1 ? [3, 6, 7].includes(i) : (i * 41 + workflowIndex * 7 + repoIndex * 5) % 9 === 0;
    const result = i === 0 ? latest : failure ? 'failure' : 'success';
    const active = result === 'in_progress' || result === 'queued';
    const minutes =
      i === 0 ? age : i * (985 + (workflowId % 220)) + (i >= 12 && workflowId !== 1 ? 43200 : 0);
    const start = now - minutes * 60000;
    const end = start + (active ? age * 90 : 126 + ((number * 31 + 22 * workflowIndex) % 147)) * 1000;
    const run = {
      id: 10000 + workflowId * 100 + i,
      number,
      status: active ? result : 'completed',
      conclusion: active ? null : result,
      head_branch: i % 3 === 1 ? 'feat/cache' : 'main',
      event: i % 3 === 1 ? 'pull_request' : 'push',
      created_at: new Date(start).toISOString(),
      updated_at: new Date(active ? now : end).toISOString(),
      head_sha: 'a21d7cf905aa0a46268a941ce569102f86205de7',
      labels:
        runner === 'linux-ci-01'
          ? ['self-hosted', 'linux']
          : name === 'iOS build'
            ? ['macOS', 'arm64']
            : ['ubuntu-latest'],
    };
    return {
      repository: { fullName, owner, name: repo },
      workflow: { id: workflowId, name, path: `.github/workflows/${filename}.yml` },
      run,
      jobs: makeJobs(run, end, runner),
    };
  });
}

export const allRuns = repositories
  .flatMap(([fullName, workflows], r) =>
    workflows.flatMap((workflow, w) => makeHistory(fullName, r, workflow, w)),
  )
  .sort((a, b) => Date.parse(b.run.created_at) - Date.parse(a.run.created_at));

export function computeStats(rows, days = 0) {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const cutoff = days ? today.getTime() - (days - 1) * 86400000 : 0;
  const stats = new Map(),
    daily = new Map();
  for (const {
    repository: { fullName: repo },
    run,
  } of rows) {
    if (Date.parse(run.created_at) < cutoff) continue;
    const date = run.created_at.slice(0, 10),
      key = `${repo}:${date}`;
    const row = stats.get(repo) || {
      _id: repo,
      totalRuns: 0,
      successfulRuns: 0,
      failedRuns: 0,
      activeRuns: 0,
      skippedRuns: 0,
      cancelledRuns: 0,
      startupFailures: 0,
    };
    const day = daily.get(key) || { repo, date, passed: 0, failed: 0 };
    row.totalRuns++;
    if (run.conclusion === 'success') {
      row.successfulRuns++;
      day.passed++;
    } else if (run.conclusion === 'failure') {
      row.failedRuns++;
      day.failed++;
    } else if (run.conclusion === 'skipped') row.skippedRuns++;
    else row.activeRuns++;
    stats.set(repo, row);
    daily.set(key, day);
  }
  return { repoStats: Array.from(stats.values()), daily: Array.from(daily.values()) };
}
