import test from 'node:test';
import assert from 'node:assert/strict';
import WorkflowRun from '../src/models/WorkflowRun.js';
import { processWorkflowJobEvent, processWorkflowRun } from '../src/services/workflowService.js';

const repository = { name: 'site', full_name: 'acme/site', owner: { login: 'acme' } };

test('workflow metadata updates do not write a snapshot of jobs or replace runner labels', async (t) => {
  const find = t.mock.method(WorkflowRun, 'findOneAndUpdate', async (query, update) => update);
  await processWorkflowRun({
    repository,
    workflow_run: { id: 42, name: 'CI', status: 'completed', conclusion: 'success' },
  });
  const [filter, update] = find.mock.calls[0].arguments;
  assert.deepEqual(filter, { 'run.id': 42 });
  assert.equal(update.$set['run.status'], 'completed');
  assert.equal(update.$set['run.conclusion'], 'success');
  assert.ok(!('jobs' in update.$set) && !('run.labels' in update.$set) && !('run' in update.$set));
});

test('non-terminal deliveries cannot replace completed jobs or change their parent status', async (t) => {
  const find = t.mock.method(WorkflowRun, 'findOneAndUpdate', async () => ({}));
  for (const status of ['queued', 'in_progress', 'completed']) {
    await processWorkflowJobEvent({
      repository,
      workflow_job: { id: 121, run_id: 42, name: 'setup', status, labels: ['linux'] },
    });
    const [match, write] = find.mock.calls.at(-1).arguments;
    assert.equal(match.jobs.$elemMatch.id, 121);
    assert.deepEqual(match.jobs.$elemMatch.status, status === 'completed' ? undefined : { $ne: 'completed' });
    assert.equal(write.$set['jobs.$'].status, status);
    assert.ok(!('run.status' in write.$set));
    assert.deepEqual(write.$addToSet['run.labels'].$each, ['linux']);
  }
});
