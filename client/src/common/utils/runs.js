// All screens share the same treatment of non-terminal and exceptional outcomes.
const active = new Set(['in_progress', 'queued', 'waiting', 'pending', 'requested']);
const failed = new Set(['failure', 'timed_out', 'startup_failure']);
export function statusKey(value) {
  if (typeof value === 'string') return value;
  // A late workflow_job can leave an old in_progress status alongside a
  // terminal conclusion. The run event clears the conclusion on a new attempt.
  return value?.conclusion || (value?.status !== 'completed' && value?.status) || 'unknown';
}
export const isFailed = (value) => failed.has(statusKey(value));
export const isActive = (value) => active.has(statusKey(value));
export const statuses = {
  success: ['Passed', 'S'],
  failure: ['Failed', 'F'],
  in_progress: ['Running', 'R'],
  queued: ['Queued', 'Q'],
  waiting: ['Waiting', 'Q'],
  pending: ['Pending', 'Q'],
  requested: ['Requested', 'Q'],
  action_required: ['Action required', 'Q'],
  timed_out: ['Timed out', 'F'],
  startup_failure: ['Startup failed', 'F'],
  cancelled: ['Cancelled', 'K'],
  skipped: ['Skipped', 'K'],
  neutral: ['Neutral', 'K'],
  stale: ['Stale', 'K'],
  unknown: ['Unknown', 'K'],
  idle: ['Idle', 'S'],
  busy: ['Busy', 'R'],
  offline: ['Offline', 'F'],
  online: ['Online', 'S'],
};
export const statusInfo = (value) => {
  const key = statusKey(value);
  return Object.hasOwn(statuses, key) ? statuses[key] : statuses.unknown;
};
const timestamp = (date) => (date ? new Date(date).getTime() : NaN);
export function durationMs({ run, jobs, lastJobAt } = {}, now = Date.now()) {
  const start = timestamp(run?.created_at);
  if (!Number.isFinite(start)) return null;
  if (isActive(run)) return Math.max(0, now - start);
  // updated_at can change months after an imported run ended. Prefer job timestamps.
  let finish = timestamp(lastJobAt);
  for (const job of jobs || []) {
    const date = timestamp(job.completed_at);
    if (Number.isFinite(date) && date >= start && (!Number.isFinite(finish) || date > finish)) finish = date;
  }
  if (!Number.isFinite(finish) || finish < start) {
    finish = timestamp(run.updated_at);
    // With no recorded job end, don't mistake a later metadata edit for weeks of execution.
    // https://docs.github.com/actions/reference/limits (workflow execution limit)
    if (finish - start > 35 * 86400000) return null;
  }
  return finish >= start ? finish - start : null;
}
export function formatMs(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const seconds = Math.floor(ms / 1000);
  if (!seconds) return ms ? '<1s' : '0s';
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
  return `${seconds}s`;
}
const dateFormats = [false, true].map(
  (withTime) =>
    new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
      ...(withTime ? { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' } : {}),
    })
);
export function shortDate(date, withTime = false) {
  const t = timestamp(date);
  return Number.isFinite(t) ? dateFormats[withTime ? 1 : 0].format(t) : '—';
}
export function relativeTime(date, now = Date.now()) {
  const delta = Math.max(0, now - timestamp(date));
  if (!Number.isFinite(delta)) return '—';
  if (delta < 60000) return 'Just now';
  if (delta < 3600000) return `${Math.floor(delta / 60000)}m ago`;
  if (delta < 86400000) return `${Math.floor(delta / 3600000)}h ago`;
  if (delta < 604800000) return `${Math.floor(delta / 86400000)}d ago`;
  return shortDate(date);
}
export const percent = (value, total) =>
  total > 0 && Number.isFinite(value) ? `${Number(((100 * value) / total).toFixed(1))}%` : '—';
export const repoPath = (name) => `/repository/${encodeURIComponent(name)}`;
export const historyPath = (name, workflow) =>
  `/workflow-history/${encodeURIComponent(name)}/${encodeURIComponent(workflow)}`;
export const runPath = (id) => `/workflow/${encodeURIComponent(id)}`;
export const githubRepoUrl = (name) =>
  `https://github.com/${String(name).split('/').map(encodeURIComponent).join('/')}`;
export const githubRunUrl = (item) =>
  `${githubRepoUrl(item.repository?.fullName)}/actions/runs/${encodeURIComponent(item.run?.id)}`;
