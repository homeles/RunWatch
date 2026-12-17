import test from 'node:test';
import assert from 'node:assert/strict';
import WorkflowRun from '../src/models/WorkflowRun.js';
import { getWorkflowBoard, getWorkflowStats } from '../src/controllers/workflowController.js';
import { getBoard, calculateWorkflowStats } from '../src/services/dashboardService.js';

// Capture the actual Mongo pipelines without a database, listeners or GitHub credentials.
function captureQueries(t, ...results) {
  const queries = [];
  t.mock.method(WorkflowRun, 'aggregate', (pipeline) => {
    queries.push(pipeline);
    return { allowDiskUse: () => Promise.resolve(results.shift()) };
  });
  return queries;
}

function request(handler, query) {
  return handler(
    { query },
    {
      status(code) {
        this.code = code;
        return this;
      },
      json(body) {
        return { code: this.code, body };
      },
    }
  );
}

const empty = { counts: [], page: [], total: [] };

test('rejects invalid or structured filters before querying Mongo', async (t) => {
  const queries = captureQueries(t);
  for (const query of [
    { org: ['owner'] },
    { org: 'org/repo' },
    { search: { value: 'name' } },
    { search: 'a'.repeat(257) },
    { status: 'completed' },
    { sort: 'unsupported' },
    { status: ['success'] },
    { pinned: ['a/b'] },
    { pinned: 'a/b,not-a-path' },
    { pageSize: '1.5' },
    { page: '1x' },
    { page: String(Number.MAX_SAFE_INTEGER) },
  ]) {
    const { code, body } = await request(getWorkflowBoard, query);
    assert.equal(code, 400);
    assert.equal(body.success, false);
  }
  for (const days of ['1', '-7', '07', ['7'], {}]) {
    const { code, body } = await request(getWorkflowStats, { days });
    assert.equal(code, 400);
    assert.equal(body.success, false);
  }
  assert.equal(queries.length, 0);
});

test('board scopes before grouping, counts workflows before status, and pages sorted repositories', async (t) => {
  const runs = [{ run: { id: 4 } }, { run: { id: 2 } }];
  const queries = captureQueries(
    t,
    [
      {
        counts: [
          { _id: 'success', count: 5 },
          { _id: 'failure', count: 4 },
          { _id: 'unknown', count: 1 },
        ],
        total: [{ count: 3 }],
        page: [{ _id: 'org/x' }],
      },
    ],
    [{ _id: 'org' }, { _id: 'other' }],
    [
      { _id: { repo: 'org/x', name: 'Build.*' }, runs },
      { _id: { repo: 'org/x', name: 'Test.*' }, runs: [] },
    ]
  );
  const { code, body } = await request(getWorkflowBoard, {
    org: 'org',
    pinned: 'org/x,org/y,org/z,org/x',
    search: '.*',
    status: 'failure',
    page: '2',
    pageSize: '2',
  });
  assert.equal(code, 200);
  assert.equal(body.success, true);
  const { repositories, organizations, counts, pagination } = body.data;
  assert.deepEqual(repositories, [
    {
      fullName: 'org/x',
      workflows: [
        { name: 'Build.*', runs },
        { name: 'Test.*', runs: [] },
      ],
    },
  ]);
  assert.deepEqual(organizations, ['org', 'other']);
  assert.deepEqual(counts, {
    all: 10,
    success: 5,
    failure: 4,
    unknown: 1,
    in_progress: 0,
    queued: 0,
    waiting: 0,
    pending: 0,
    requested: 0,
    skipped: 0,
    cancelled: 0,
    timed_out: 0,
    startup_failure: 0,
    action_required: 0,
    neutral: 0,
    stale: 0,
  });
  assert.deepEqual(pagination, { page: 2, pageSize: 2, total: 3, totalPages: 2 });

  const [summary, orgs, page] = queries;
  const scope = summary[0].$match;
  assert.deepEqual(scope['repository.fullName'].$in, ['org/x', 'org/y', 'org/z']);
  assert.match('org/x', scope['repository.fullName'].$regex);
  assert.doesNotMatch('organization/x', scope['repository.fullName'].$regex);
  for (const pattern of [scope.$or[0]['repository.fullName'], scope.$or[1]['workflow.name']]) {
    assert.equal(pattern.ignoreCase, true);
    assert.match('Build.*', pattern);
    assert.doesNotMatch('Build', pattern);
  }
  assert.deepEqual(orgs[0], { $group: { _id: '$repository.fullName' } });
  const group = summary.find((stage) => stage.$group).$group;
  assert.equal(group._id.repo, '$repository.fullName');
  assert.equal(group._id.name.$ifNull[0], '$workflow.name');
  assert.equal(group.latest.$top.sortBy.created, -1);
  assert.deepEqual(group.latest.$top.output.status.$let.vars.key.$ifNull, ['$run.conclusion', '$run.status']);
  const { counts: countStages, total, page: pageStages } = summary.at(-1).$facet;
  assert.deepEqual(countStages, [{ $group: { _id: '$latest.status', count: { $sum: 1 } } }]);
  const filteredRepos = [
    { $match: { 'latest.status': 'failure' } },
    { $group: { _id: '$_id.repo', newestRun: { $max: '$latest.created' } } },
  ];
  assert.deepEqual(total, [...filteredRepos, { $count: 'count' }]);
  assert.deepEqual(pageStages, [
    ...filteredRepos,
    { $sort: { newestRun: -1, _id: 1 } },
    { $skip: 2 },
    { $limit: 2 },
  ]);

  assert.deepEqual(page[0].$match, { 'repository.fullName': { $in: ['org/x'] }, $or: scope.$or });
  const groupIndex = page.findIndex((stage) => stage.$group);
  const history = page[groupIndex].$group.ids.$topN;
  assert.equal(history.n, 10);
  assert.equal(history.output, '$_id');
  assert.deepEqual(page[groupIndex + 1], filteredRepos[0]); // Do not strip older, non-failing runs.
  assert.equal(page[groupIndex + 2].$sort['latest.created'], -1);
  const lookup = page.at(-1).$lookup;
  assert.equal(lookup.localField, 'ids');
  assert.equal(lookup.foreignField, '_id');
  assert.deepEqual(lookup.pipeline.find((stage) => stage.$sort).$sort, history.sortBy);
  const projection = lookup.pipeline.at(-1).$project;
  assert.equal(projection.jobs, undefined);
  assert.equal(projection.run.labels, undefined);
  assert.equal(projection.run.id, '$run.id');
  assert.deepEqual(projection.workflow.name, group._id.name);
  assert.deepEqual(projection.run.status.$ifNull, ['$run.status', 'unknown']);
  assert.deepEqual(projection.jobCount.$size.$cond, [{ $isArray: '$jobs' }, '$jobs', []]);
  assert.deepEqual(projection.completedJobs.$size.$filter.cond, { $eq: ['$$job.status', 'completed'] });
});

test('empty or out-of-range pages skip history hydration, clamp sizes and preserve filters', async (t) => {
  const queries = captureQueries(t, [empty], [], [{ ...empty, total: [{ count: 2 }] }], []);
  const zero = await getBoard({ pageSize: '0', page: '-1', pinned: '' });
  assert.deepEqual(zero.pagination, { page: 1, pageSize: 1, total: 0, totalPages: 0 });
  assert.equal(zero.counts.all, 0);
  assert.deepEqual(queries[0][0].$match['repository.fullName'].$in, []);
  const beyond = await getBoard({ page: '3', pageSize: '500', status: 'requested' });
  assert.deepEqual(beyond.pagination, { page: 3, pageSize: 100, total: 2, totalPages: 1 });
  assert.deepEqual(beyond.repositories, []);
  assert.equal(queries.length, 4);
});

test('stats distinguish all stored runs from outcomes, including startup failures and timeouts', async (t) => {
  const stats = [
    {
      _id: 'org/one',
      totalRuns: 8,
      successfulRuns: 2,
      failedRuns: 2,
      startupFailures: 1,
      skippedRuns: 1,
      cancelledRuns: 1,
      activeRuns: 2,
      inProgressRuns: 1,
    },
    {
      _id: 'org/two',
      totalRuns: 2,
      successfulRuns: 1,
      failedRuns: 0,
      startupFailures: 0,
      skippedRuns: 0,
      cancelledRuns: 0,
      activeRuns: 0,
      inProgressRuns: 0,
    },
  ];
  const daily = [{ repo: 'org/one', date: '2026-01-02', passed: 2, failed: 2 }];
  const queries = captureQueries(t, stats, daily, []);
  const result = await calculateWorkflowStats('0', new Date('2026-01-02T18:34:00Z'));
  const [totals, chart, sample] = queries;
  assert.deepEqual(result, {
    totalStored: 10,
    totalRuns: 8,
    successfulRuns: 3,
    failedRuns: 2,
    startupFailures: 1,
    skippedRuns: 1,
    cancelledRuns: 1,
    activeRuns: 2,
    inProgressRuns: 1,
    successRate: '60.00',
    repoStats: stats,
    daily,
    recentRuns: [],
  });
  assert.equal(
    totals.some((stage) => stage.$match),
    false
  );
  // Every view must agree when a late job event regresses a terminal run's status.
  for (const pipeline of [totals, chart]) {
    const result = pipeline.find((stage) => stage.$set?.status).$set.status;
    assert.deepEqual(result.$let.vars.key.$ifNull, ['$run.conclusion', '$run.status']);
  }
  const metrics = totals.find((stage) => stage.$group).$group;
  const byDay = chart.find((stage) => stage.$group).$group;
  assert.deepEqual(metrics.failedRuns.$sum.$cond[0].$in[1], ['failure', 'startup_failure', 'timed_out']);
  assert.deepEqual(metrics.failedRuns, byDay.failed);
  assert.deepEqual(metrics.successfulRuns, byDay.passed);
  assert.deepEqual(metrics.activeRuns.$sum.$cond[0].$in[1], [
    'in_progress',
    'queued',
    'waiting',
    'pending',
    'requested',
  ]);
  assert.equal(byDay._id.date.$dateToString.timezone, 'UTC');
  assert.equal(chart[0].$match.$or[0]['run.created_at'].$gte.toISOString(), '2025-12-20T00:00:00.000Z');
  assert.equal(sample.find((stage) => stage.$limit).$limit, 100);
});

test('7/30/90 days include today in UTC, daily bars stop at 14 days and empty results stay numeric', async (t) => {
  const queries = captureQueries(t, [], [], [], [], [], [], [], [], []);
  const now = new Date('2026-01-02T00:00:01Z');
  for (const days of [7, 30, 90]) {
    const result = await calculateWorkflowStats(String(days), now);
    assert.equal(result.successRate, 0);
    assert.equal(result.totalStored, 0);
    const [totals, chart] = queries.splice(0, 3);
    const end = new Date('2026-01-03T00:00:00Z');
    for (const [pipeline, span] of [
      [totals, days],
      [chart, Math.min(days, 14)],
    ]) {
      const start = new Date(end.getTime() - span * 86400000);
      assert.deepEqual(pipeline[0].$match.$or[0]['run.created_at'], { $gte: start, $lt: end });
      assert.deepEqual(pipeline[0].$match.$or[1]['run.created_at'], {
        $gte: start.toISOString(),
        $lt: end.toISOString(),
      });
    }
  }
});
