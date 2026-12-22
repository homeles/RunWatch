// CI-only smoke test against the disposable Compose database. It never reads
// the configured App credentials or triggers any sync or webhook deliveries.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import WorkflowRun from '../src/models/WorkflowRun.js';
import { processWorkflowJobEvent, processWorkflowRun, updateWorkflowJobs } from '../src/services/workflowService.js';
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
  const newest = await getBoard({ org: owner, pageSize: '1' });
  assert.equal(newest.repositories[0].fullName, `${owner}/worker`);
  const first = await getBoard({ org: owner, pageSize: '1', sort: 'name' });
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
  const second = await getBoard({ org: owner, pageSize: '1', page: '2', sort: 'name' });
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
  // Reproduce a matrix setup job arriving queued → completed → in_progress.
  // Use a distinct new run so this also covers a job arriving before its parent.
  const repository = { id: 123, full_name: fullName, name: 'site', owner: { login: owner } };
  const runId = 100000 + Math.floor(Math.random() * 100000000);
  const job = (id, status) =>
    processWorkflowJobEvent({
      repository,
      workflow_job: {
        id,
        run_id: runId,
        name: `job-${id}`,
        workflow_name: 'Matrix',
        status,
        created_at: new Date(now),
        started_at: status === 'queued' ? null : new Date(now + 1000),
        completed_at: status === 'completed' ? new Date(now + 2000) : null,
        conclusion: status === 'completed' ? 'success' : null,
        labels: [`runner-${id}`],
        steps:
          status === 'completed'
            ? [{ name: 'Build', status: 'completed', conclusion: 'success', number: 1 }]
            : [],
      },
    });
  const run = (status) =>
    processWorkflowRun({
      repository,
      workflow_run: {
        id: runId,
        name: 'Matrix',
        run_number: 1,
        workflow_id: 1234,
        created_at: new Date(now),
        updated_at: new Date(now + 3000),
        status,
        conclusion: status === 'completed' ? 'success' : null,
      },
    });
  const early = await job(1, 'queued');
  assert.equal(early.jobs[0].status, 'queued');
  const completed = await job(1, 'completed');
  assert.equal(completed.jobs[0].conclusion, 'success');
  await run('in_progress');
  const late = await job(1, 'in_progress');
  assert.equal(late.jobs[0].status, 'completed');
  assert.equal(late.jobs[0].steps.length, 1);
  await Promise.all(Array.from({ length: 10 }, (_, i) => job(i + 2, 'queued')));
  await Promise.all([run('completed'), ...Array.from({ length: 10 }, (_, i) => job(i + 2, 'completed'))]);
  await job(1, 'queued');
  const final = await job(1, 'in_progress');
  assert.equal(final.run.status, 'completed');
  assert.equal(final.run.conclusion, 'success');
  assert.equal(final.jobs.length, 11);
  assert.equal(new Set(final.jobs.map((x) => x.id)).size, 11);
  assert.equal(final.run.labels.length, 11);
  assert.ok(
    final.jobs.every((j) => j.status === 'completed' && j.conclusion === 'success' && j.steps.length === 1)
  );
  const runFirst = await processWorkflowRun({
    repository,
    workflow_run: { id: runId + 1, name: 'Run first', created_at: new Date(now), status: 'queued' },
  });
  assert.equal(runFirst.run.status, 'queued');
  assert.equal(runFirst.jobs.length, 0);
  // A sync must return the new job data, not the previous version of the document.
  const synced = await updateWorkflowJobs(runId + 1, [{
    id: 500, name: 'checks', status: 'completed', conclusion: 'failure',
    steps: [{ number: 1, name: 'test', status: 'completed', conclusion: 'failure' }],
  }]);
  assert.equal(synced.jobs[0].steps[0].conclusion, 'failure');
  assert.equal(synced._id.toString(), runFirst._id.toString());
  const finished = await processWorkflowRun({
    repository,
    workflow_run: { id: runId + 1, name: 'Run first', status: 'completed', conclusion: 'failure' },
  });
  assert.equal(finished.run.conclusion, 'failure');
  assert.equal(finished.jobs[0].id, 500);
  assert.equal(finished._id.toString(), runFirst._id.toString());
  console.log('MongoDB: 11 parallel jobs preserved after late and duplicate webhook events.');
  console.log(
    'MongoDB: board history, job projection, latest status, pins, search, pagination and daily statistics passed.'
  );
} finally {
  await WorkflowRun.deleteMany({ 'repository.fullName': { $in: [fullName, `${owner}/worker`] } });
  await mongoose.disconnect();
}
