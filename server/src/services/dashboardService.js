import WorkflowRun from '../models/WorkflowRun.js';

const FAILED = ['failure', 'startup_failure', 'timed_out'];
const ACTIVE = ['in_progress', 'queued', 'waiting', 'pending', 'requested'];
const STATUSES = [
  'success',
  ...FAILED,
  ...ACTIVE,
  'skipped',
  'cancelled',
  'action_required',
  'neutral',
  'stale',
  'unknown',
];
const REPO = /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class DashboardQueryError extends Error {}

function positiveInteger(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new DashboardQueryError('Invalid pagination');
  }
  return Math.max(1, Number(value));
}

function boardFilters({ org = '', search = '', status = 'all', sort = 'recent', pinned, page, pageSize }) {
  if (typeof org !== 'string' || !/^[a-zA-Z0-9._-]{0,100}$/.test(org)) {
    throw new DashboardQueryError('Invalid organization');
  }
  if (typeof search !== 'string' || search.length > 256 || search.includes('\0')) {
    throw new DashboardQueryError('Invalid search');
  }
  if (!['recent', 'name'].includes(sort)) throw new DashboardQueryError('Invalid repository order');
  if (status !== 'all' && !STATUSES.includes(status)) {
    throw new DashboardQueryError('Invalid status filter');
  }
  page = positiveInteger(page, 1);
  pageSize = Math.min(100, positiveInteger(pageSize, 30));
  if (!Number.isSafeInteger((page - 1) * pageSize)) throw new DashboardQueryError('Invalid pagination');

  // fullName is also available on older records without repository.owner.login.
  const scope = { $regex: org ? new RegExp(`^${escapeRegex(org)}/`) : REPO };
  if (pinned !== undefined) {
    if (typeof pinned !== 'string') throw new DashboardQueryError('Invalid pinned repositories');
    const names = pinned === '' ? [] : pinned.split(',').map((name) => name.trim());
    if (!names.every((name) => REPO.test(name))) throw new DashboardQueryError('Invalid pinned repositories');
    // An explicitly empty pinned view must not accidentally show all repositories.
    scope.$in = [...new Set(names)];
  }
  const match = { 'repository.fullName': scope };
  if (search) {
    const literal = new RegExp(escapeRegex(search), 'i');
    match.$or = [{ 'repository.fullName': literal }, { 'workflow.name': literal }];
  }
  return { match, status, sort, page, pageSize };
}

// Restored backups may contain ISO strings instead of BSON dates. Missing or invalid
// timestamps sort last and never abort a whole dashboard refresh.
const dateOrNull = (input) => ({ $convert: { input, to: 'date', onError: null, onNull: null } });
const statusKey = {
  $let: {
    // Match the client and job metrics: a late job can carry an old status,
    // but a non-null run conclusion is final until a new attempt clears it.
    vars: { key: { $ifNull: ['$run.conclusion', '$run.status'] } },
    in: { $cond: [{ $in: ['$$key', STATUSES] }, '$$key', 'unknown'] },
  },
};
const newest = { created: -1, 'run.id': -1, _id: -1 };
const workflowName = { $ifNull: ['$workflow.name', 'Unknown workflow'] };

// First pass: retain only the latest status for each workflow. On the selected
// repository page, also keep at most ten IDs per workflow, never job documents.
function workflows(match, history = false) {
  return [
    { $match: match },
    { $set: { created: dateOrNull('$run.created_at') } },
    {
      $group: {
        _id: { repo: '$repository.fullName', name: workflowName },
        latest: { $top: { sortBy: newest, output: { status: statusKey, created: '$created' } } },
        ...(history && { ids: { $topN: { sortBy: newest, n: 10, output: '$_id' } } }),
      },
    },
  ];
}

const jobs = { $cond: [{ $isArray: '$jobs' }, '$jobs', []] };
const compactRun = {
  _id: 0,
  repository: { id: '$repository.id', fullName: '$repository.fullName', name: '$repository.name' },
  workflow: { id: '$workflow.id', name: workflowName, path: '$workflow.path' },
  run: {
    id: '$run.id',
    number: '$run.number',
    url: '$run.url',
    status: { $ifNull: ['$run.status', 'unknown'] },
    conclusion: { $ifNull: ['$run.conclusion', null] },
    created_at: '$run.created_at',
    updated_at: '$run.updated_at',
    head_branch: '$run.head_branch',
    event: '$run.event',
  },
  // A later metadata edit must not make a completed run look months long.
  lastJobAt: { $max: { $map: { input: jobs, as: 'job', in: dateOrNull('$$job.completed_at') } } },
  jobCount: { $size: jobs },
  completedJobs: {
    $size: {
      $filter: {
        input: jobs,
        as: 'job',
        cond: { $eq: ['$$job.status', 'completed'] },
      },
    },
  },
};

export async function getBoard(query) {
  const { match, status, sort, page, pageSize } = boardFilters(query);
  const selected = status === 'all' ? [] : [{ $match: { 'latest.status': status } }];
  // Rank the whole filtered set, not just the current page. Metadata edits and
  // historical backfills must not promote an old execution to the top.
  const repositories = [
    ...selected,
    { $group: { _id: '$_id.repo', newestRun: { $max: '$latest.created' } } },
  ];
  const order = sort === 'name' ? { _id: 1 } : { newestRun: -1, _id: 1 };
  const [[summary], organizations] = await Promise.all([
    WorkflowRun.aggregate([
      ...workflows(match),
      {
        $facet: {
          counts: [{ $group: { _id: '$latest.status', count: { $sum: 1 } } }],
          total: [...repositories, { $count: 'count' }],
          page: [...repositories, { $sort: order }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
        },
      },
    ]).allowDiskUse(true),
    // The selector is independent of all board filters. Split only distinct names.
    WorkflowRun.aggregate([
      { $group: { _id: '$repository.fullName' } },
      { $match: { _id: REPO } },
      { $group: { _id: { $arrayElemAt: [{ $split: ['$_id', '/'] }, 0] } } },
      { $sort: { _id: 1 } },
    ]).allowDiskUse(true),
  ]);

  const counts = Object.fromEntries(['all', ...STATUSES].map((key) => [key, 0]));
  for (const { _id, count } of summary.counts) {
    counts[_id] = count;
    counts.all += count;
  }
  const total = summary.total[0]?.count || 0;
  const names = summary.page.map((row) => row._id);
  const byRepo = new Map(names.map((name) => [name, []]));
  if (names.length) {
    const rows = await WorkflowRun.aggregate([
      ...workflows({ ...match, 'repository.fullName': { $in: names } }, true),
      ...selected,
      { $sort: { '_id.repo': 1, 'latest.created': -1, '_id.name': 1 } },
      // Only hydrate selected IDs. $lookup does not preserve the input ID order.
      {
        $lookup: {
          from: WorkflowRun.collection.name,
          localField: 'ids',
          foreignField: '_id',
          as: 'runs',
          pipeline: [
            { $set: { created: dateOrNull('$run.created_at') } },
            { $sort: newest },
            { $project: compactRun },
          ],
        },
      },
    ]).allowDiskUse(true);
    for (const { _id, runs } of rows) {
      byRepo.get(_id.repo).push({ name: _id.name, runs });
    }
  }
  return {
    repositories: names.map((fullName) => ({ fullName, workflows: byRepo.get(fullName) })),
    organizations: organizations.map((row) => row._id),
    counts,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

const DAY = 86_400_000;
const countStatuses = (...statuses) => ({ $sum: { $cond: [{ $in: ['$status', statuses] }, 1, 0] } });

// Keep the first predicate indexable for both BSON dates and ISO backup data.
// The second predicate rejects malformed strings after conversion.
function since(start, end) {
  const range = { $gte: start, $lt: end };
  return [
    {
      $match: {
        $or: [
          { 'run.created_at': range },
          { 'run.created_at': { $gte: start.toISOString(), $lt: end.toISOString() } },
        ],
      },
    },
    { $set: { created: dateOrNull('$run.created_at') } },
    { $match: { created: range } },
  ];
}

export async function calculateWorkflowStats(days = '0', now = new Date()) {
  if (!['0', '7', '30', '90'].includes(days)) {
    throw new DashboardQueryError('Days must be 0, 7, 30 or 90');
  }
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const lastDays = (n) => since(new Date(end.getTime() - n * DAY), end);
  const window = Number(days);
  const [stats, daily, recentRuns] = await Promise.all([
    WorkflowRun.aggregate([
      ...(window ? lastDays(window) : [{ $set: { created: dateOrNull('$run.created_at') } }]),
      { $set: { status: statusKey } },
      {
        $group: {
          _id: '$repository.fullName',
          totalRuns: { $sum: 1 },
          successfulRuns: countStatuses('success'),
          failedRuns: countStatuses(...FAILED),
          startupFailures: countStatuses('startup_failure'),
          skippedRuns: countStatuses('skipped'),
          cancelledRuns: countStatuses('cancelled'),
          activeRuns: countStatuses(...ACTIVE),
          inProgressRuns: countStatuses('in_progress'),
          avgDuration: {
            $avg: {
              $cond: [
                { $in: ['$status', ['skipped', 'cancelled']] },
                null,
                { $subtract: [dateOrNull('$run.updated_at'), '$created'] },
              ],
            },
          },
        },
      },
      { $sort: { totalRuns: -1, _id: 1 } },
    ]).allowDiskUse(true),
    WorkflowRun.aggregate([
      ...lastDays(Math.min(window || 14, 14)),
      { $set: { status: statusKey } },
      {
        $group: {
          _id: {
            repo: '$repository.fullName',
            date: { $dateToString: { date: '$created', format: '%Y-%m-%d', timezone: 'UTC' } },
          },
          passed: countStatuses('success'),
          failed: countStatuses(...FAILED),
        },
      },
      { $project: { _id: 0, repo: '$_id.repo', date: '$_id.date', passed: 1, failed: 1 } },
      { $sort: { date: 1, repo: 1 } },
    ]).allowDiskUse(true),
    // Compatibility sample only. Charts must use daily, which includes every run.
    WorkflowRun.aggregate([
      ...lastDays(7),
      { $sort: newest },
      { $limit: 100 },
      { $project: { repository: 1, workflow: 1, run: 1 } },
    ]).allowDiskUse(true),
  ]);

  const totals = {
    totalRuns: 0,
    successfulRuns: 0,
    failedRuns: 0,
    startupFailures: 0,
    skippedRuns: 0,
    cancelledRuns: 0,
    activeRuns: 0,
    inProgressRuns: 0,
  };
  for (const row of stats) {
    for (const key of Object.keys(totals)) totals[key] += row[key];
  }
  const outcomes = totals.successfulRuns + totals.failedRuns;
  return {
    ...totals,
    totalStored: totals.totalRuns,
    // Keep the old top-level totalRuns definition; repository totals include all stored runs.
    totalRuns: totals.totalRuns - totals.skippedRuns - totals.cancelledRuns,
    successRate: outcomes ? ((totals.successfulRuns / outcomes) * 100).toFixed(2) : 0,
    repoStats: stats.filter((row) => typeof row._id === 'string' && REPO.test(row._id)),
    daily: daily.filter((row) => typeof row.repo === 'string' && REPO.test(row.repo)),
    recentRuns,
  };
}
