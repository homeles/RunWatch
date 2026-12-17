import { formatMs } from '../../common/utils/runs';

export const fmt = (number) => (number == null ? '—' : number.toLocaleString('en-US'));
export const errorCount = (errors) => `${fmt(errors.length)} error${errors.length === 1 ? '' : 's'}`;
export const isSyncing = (sync) => sync?.status === 'in_progress' || sync?.status === 'paused';

export function matchesInstallation(sync, installation) {
  if (!installation || !sync?.organization) return false;
  const { id, name } = sync.organization;
  return id != null ? String(id) === String(installation.id) : name === installation.account.login;
}

export function previousSync(history, installation) {
  // /sync/history is sorted newest first and may contain other installations.
  return history.find((sync) => !isSyncing(sync) && matchesInstallation(sync, installation));
}

export function syncSummary(sync) {
  const { results = {}, startedAt, completedAt, status } = sync;
  const progress = (status === 'interrupted' && results.lastProgress) || results.progress;
  const final = status === 'completed';
  return {
    progress,
    total: results.totalRepositories ?? progress?.totalRepos ?? results.repositories,
    repos: final ? results.repositories : (progress?.processedRepos ?? results.repositories),
    workflows: final ? results.workflows : (progress?.processedWorkflows ?? results.workflows),
    runs: final ? results.runs : (progress?.processedRuns ?? results.runs),
    duration: formatMs(Date.parse(completedAt) - Date.parse(startedAt)),
    errors: results.errors || [],
  };
}

// Socket indices are one-based. Normalize them to the persisted progress shape
// so the page and its open details dialog can share a single live record.
export function withProgress(sync, live) {
  if (!live) return sync;
  if (live.completed) return null;
  const { details, rateLimits, status, message } = live;
  const results = { ...sync?.results };
  if (rateLimits) results.rateLimits = rateLimits;
  if (live.progress != null) {
    results.progress = {
      ...results.progress,
      ...details,
      current: live.progress,
      currentRepo: live.currentRepo,
      currentWorkflow: live.currentWorkflow,
      repoIndex: details?.currentRepoIndex != null ? details.currentRepoIndex - 1 : null,
      workflowIndex: details?.currentWorkflowIndex != null ? details.currentWorkflowIndex - 1 : null,
    };
  }
  return { ...sync, results, message, status: status || sync?.status || 'in_progress' };
}
