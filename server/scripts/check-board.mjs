// CI-only smoke test against the disposable Compose database. It never reads
// the configured App credentials or triggers any sync or webhook deliveries.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import WorkflowRun from '../src/models/WorkflowRun.js';
import { getBoard, calculateWorkflowStats } from '../src/services/dashboardService.js';

if (process.env.RUNWATCH_TEST_DB !== 'disposable') {
  throw new Error('Run this check only against a disposable test database.');
}
await mongoose.connect(process.env.MONGODB_URI);
const owner = `board-ci-${randomUUID()}`;
const fullName = `${owner}/site`;
const now = Date.now();
const records = Array.from({ length: 25 }, (_, i) => ({
  repository: { fullName, name: 'site' },
  workflow: { name: 'CI (unit)' },
  run: {
    id: i + 1,
    number: i + 1,
    status: i === 24 ? 'in_progress' : 'completed',
    conclusion: i === 24 ? 'failure' : 'success',
    created_at: new Date(now - 60000 * (26 - i)),
    updated_at: new Date(now - 60000 * (26 - i) + 4000),
  },
  jobs: [
    { id: i + 50, name: 'test', status: 'completed', completed_at: new Date(now - 60000 * (26 - i) + 3000) },
  ],
}));
records.push({
  repository: { fullName: `${owner}/worker` },
  workflow: { name: 'Deploy' },
  run: { id: 30, status: 'queued', created_at: new Date(now) },
});
try {
  await WorkflowRun.init();
  await WorkflowRun.insertMany(records);
  const first = await getBoard({ org: owner, pageSize: '1' });
  assert.equal(first.pagination.total, 2);
  assert.equal(first.counts.all, 2);
  assert.equal(first.counts.failure, 1);
  assert.equal(first.counts.queued, 1);
  assert.equal(first.repositories[0].fullName, fullName);
  const [{ runs }] = first.repositories[0].workflows;
  assert.deepEqual(
    runs.map((r) => r.run.id),
    [25, 24, 23, 22, 21, 20, 19, 18, 17, 16]
  );
  assert.equal(runs[0].jobCount, 1);
  assert.equal(runs[0].completedJobs, 1);
  assert.ok(!('jobs' in runs[0]));
  assert.equal(runs[0].lastJobAt.getTime(), records[24].jobs[0].completed_at.getTime());
  const second = await getBoard({ org: owner, pageSize: '1', page: '2' });
  assert.equal(second.repositories[0].fullName, `${owner}/worker`);
  const pinned = await getBoard({ org: owner, search: '(unit)', pinned: fullName, status: 'failure' });
  assert.equal(pinned.repositories[0].workflows[0].runs.length, 10);
  assert.equal((await getBoard({ org: owner, status: 'success' })).pagination.total, 0);
  const stats = await calculateWorkflowStats('7');
  const repo = stats.repoStats.find((row) => row._id === fullName);
  assert.equal(repo.totalRuns, 25);
  assert.equal(repo.failedRuns, 1);
  assert.equal(repo.successfulRuns, 24);
  assert.equal(
    stats.daily.filter((d) => d.repo === fullName).reduce((sum, d) => sum + d.passed + d.failed, 0),
    25
  );
  console.log(
    'MongoDB: board history, job projection, latest status, pins, search, pagination and daily statistics passed.'
  );
} finally {
  await WorkflowRun.deleteMany({ 'repository.fullName': { $in: [fullName, `${owner}/worker`] } });
  await mongoose.disconnect();
}
