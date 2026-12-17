import { allRuns, organizations, computeStats } from './mockData';
import { demoFleet } from './mockFleet';

// State belongs to this page only. Reloading recreates the original sample data.
let rows = [...allRuns];
const now = Date.now();
const findRun = (id) => rows.find((x) => x.run.id === Number(id));
function syncRecord(installation, maxWorkflowRuns, completed) {
  const {
    id,
    account: { login: name },
  } = installation;
  const selected = rows.filter((x) => x.repository.owner === name);
  const counts = new Map();
  for (const { workflow } of selected)
    counts.set(workflow.id, Math.min(maxWorkflowRuns, (counts.get(workflow.id) || 0) + 1));
  const repositories = new Set(selected.map((x) => x.repository.fullName)).size;
  return {
    _id: `sync-${id}-${completed}`,
    organization: { id, name, type: 'Organization' },
    status: 'completed',
    startedAt: new Date(completed - 60000).toISOString(),
    completedAt: new Date(completed).toISOString(),
    config: { maxWorkflowRuns },
    results: {
      organization: name,
      totalRepositories: repositories,
      repositories,
      workflows: counts.size,
      runs: Array.from(counts.values()).reduce((a, b) => a + b, 0),
      errors: [],
    },
  };
}
const history = organizations.map((org, i) => syncRecord(org, 50, now - 9000000 - i * 86400000));
const mockApiService = {
  async getWorkflowRuns() {
    return { data: rows };
  },
  async getRepoWorkflowRuns(repo, workflow) {
    return {
      data: rows.filter((x) => x.repository.fullName === repo && (!workflow || x.workflow.name === workflow)),
    };
  },
  async getWorkflowRunById(id) {
    return findRun(id);
  },
  async deleteWorkflowRun(id) {
    rows = rows.filter((x) => x.run.id !== Number(id));
  },
  async syncWorkflowRun(id) {
    return findRun(id);
  },
  async syncWorkflowRuns(repo) {
    return rows.filter((x) => x.repository.fullName === repo);
  },
  async syncStaleWorkflowRuns() {
    return { synced: 0, failed: 0 };
  },
  async getWorkflowStats(days) {
    return computeStats(rows, days);
  },
  async getOrganizations() {
    return { data: organizations };
  },
  async getRunnersStatus() {
    return { available: true };
  },
  async getRunners() {
    return demoFleet(rows);
  },
  async invalidateRunnerCache() {
    return { invalidated: true };
  },
  async getRateLimits() {
    const checkedAt = Date.now();
    return organizations.map(({ id, account: { login } }, i) => {
      const limit = 15000,
        remaining = [14759, 11354, 9564][i];
      const firstReset = now + [12, 27, 37][i] * 60000;
      const resetAt = firstReset + Math.max(0, Math.floor((checkedAt - firstReset) / 3600000) + 1) * 3600000;
      return { id, login, remaining, limit, used: limit - remaining, checkedAt, resetAt };
    });
  },
  async getJobMetrics() {
    const metrics = Object.fromEntries(
      organizations.map(({ account }) => [account.login, { queued: 0, inProgress: 0 }]),
    );
    for (const { repository, jobs } of rows)
      for (const job of jobs) {
        if (job.status === 'queued') metrics[repository.owner].queued++;
        if (job.status === 'in_progress') metrics[repository.owner].inProgress++;
      }
    return metrics;
  },
  async getDatabaseStatus() {
    return {
      ok: 1,
      totalWorkflows: rows.length,
      collections: 2,
      indexes: 4,
      dataSize: 2850000,
      storageSize: 3200000,
      avgObjSize: 8200,
      lastUpdated: { run: rows[0] },
    };
  },
  async getSyncHistory() {
    return { data: history.slice(0, 10) };
  },
  async getActiveSync() {
    return { data: null };
  },
  async syncGitHubData(id, { maxWorkflowRuns }) {
    const installation = organizations.find((x) => String(x.id) === String(id));
    const record = syncRecord(installation, maxWorkflowRuns, Date.now());
    history.unshift(record);
    return { results: record.results };
  },
};
export default mockApiService;
