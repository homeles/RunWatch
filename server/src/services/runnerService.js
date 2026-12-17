import WorkflowRun from '../models/WorkflowRun.js';
import { discoverFleet } from './runnerDiscovery.js';

// Both tabs, the permission probe and any concurrent viewers use one snapshot.
export function fleetCache(load, ttlMs = 120000) {
  let snapshot, cachedAt, pending;
  const valid = () => Boolean(snapshot && Date.now() - cachedAt < ttlMs);
  const get = async () => {
    if (valid()) return snapshot;
    if (!pending) {
      pending = load()
        .then((value) => {
          if (value.readable !== false) {
            snapshot = value;
            cachedAt = Date.now();
          }
          return snapshot;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
  return {
    get,
    invalidate() {
      snapshot = null;
      cachedAt = null;
    },
    info: () => ({
      ttlMs,
      cachedAt: cachedAt ? new Date(cachedAt).toISOString() : null,
      ageMs: cachedAt ? Date.now() - cachedAt : null,
      valid: valid(),
    }),
  };
}
const cache = fleetCache(discoverFleet);
export const getFleet = cache.get;
export const getAllRunners = async () => (await getFleet()).runners;
export const getRunnerById = async (runnerId) =>
  (await getAllRunners()).find((r) => r.id === Number(runnerId)) ?? null;
export const invalidateCache = cache.invalidate;
export const getCacheInfo = cache.info;

// Prefer the job's runner ID, falling back to its name only when absent. Names
// can be reused in unrelated repositories and organizations.
export function matchActiveJobs(runners, activeRuns) {
  return runners.map((runner) => {
    if (runner.status !== 'busy') return runner;
    for (const { repository, run, workflow, jobs = [] } of activeRuns) {
      const repo = repository?.fullName;
      if (!repo) continue;
      const login = repo.split('/')[0].toLowerCase();
      if (runner.scope === 'repo' && repo.toLowerCase() !== `${runner.owner}/${runner.repo}`.toLowerCase())
        continue;
      if (!runner.organizations.some((org) => org.toLowerCase() === login)) continue;
      const matches = (data) =>
        data.runner_id != null ? data.runner_id === runner.id : data.runner_name === runner.name;
      const job = jobs.find((j) => j.status === 'in_progress' && matches(j));
      if (!job && (jobs.length || !matches(run))) continue;
      return {
        ...runner,
        activeJob: {
          workflowName: workflow?.name ?? null,
          workflowRunId: run.id,
          workflowRunUrl: run.url ?? null,
          jobName: job?.name ?? null,
          repository: repo,
        },
      };
    }
    return runner;
  });
}

export async function enrichRunnersWithActiveJobs(runners) {
  const busy = runners.filter((r) => r.status === 'busy');
  if (!busy.length) return runners;
  const ids = busy.map((r) => r.id);
  const names = busy.map((r) => r.name);
  try {
    const docs = await WorkflowRun.find({
      'run.status': 'in_progress',
      'run.conclusion': null,
      $or: [
        { 'jobs.runner_id': { $in: ids } },
        { 'jobs.runner_name': { $in: names } },
        { 'run.runner_id': { $in: ids } },
        { 'run.runner_name': { $in: names } },
      ],
    })
      .select(
        'repository.fullName workflow.name run.id run.url run.runner_name run.runner_id jobs.name jobs.status jobs.runner_id jobs.runner_name'
      )
      .sort({ 'run.created_at': -1 })
      .lean();
    return matchActiveJobs(runners, docs);
  } catch {
    console.warn('Could not load active jobs for the runner inventory.');
    return runners;
  }
}
