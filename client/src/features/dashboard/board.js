import { statusKey } from '../../common/utils/runs';
import apiService from '../../api/apiService';

// GitHub Pages uses an in-memory provider (no backend, and its pages contain runs,
// not repositories). Keep its navigation and filters in sync with /api/board.
export function groupDemoRuns(items, { page, pageSize, org, search, status, sort, pinned }) {
  const byRepo = new Map();
  const allowed = pinned === undefined ? null : new Set(pinned.split(','));
  const logins = new Set();
  const term = search.toLowerCase();
  for (const item of items) {
    const repo = item.repository?.fullName;
    const workflow = item.workflow?.name;
    if (!repo || !workflow || !item.run?.id) continue;
    const login = repo.split('/')[0];
    logins.add(login);
    if ((org && login !== org) || (allowed && !allowed.has(repo))) continue;
    if (!repo.toLowerCase().includes(term) && !workflow.toLowerCase().includes(term)) continue;
    if (!byRepo.has(repo)) byRepo.set(repo, new Map());
    const group = byRepo.get(repo);
    if (!group.has(workflow)) group.set(workflow, []);
    group.get(workflow).push(item);
  }
  const counts = { all: 0 };
  const repositories = [];
  for (const [fullName, groups] of byRepo) {
    const workflows = [];
    for (const [name, runs] of groups) {
      runs.sort((a, b) => Date.parse(b.run.created_at) - Date.parse(a.run.created_at) || b.run.id - a.run.id);
      const key = statusKey(runs[0].run);
      counts.all++;
      counts[key] = (counts[key] || 0) + 1;
      if (status === 'all' || key === status) workflows.push({ name, runs: runs.slice(0, 10) });
    }
    workflows.sort((a, b) => Date.parse(b.runs[0].run.created_at) - Date.parse(a.runs[0].run.created_at));
    if (workflows.length) repositories.push({ fullName, workflows });
  }
  const newest = (repo) => Date.parse(repo.workflows[0].runs[0].run.created_at);
  repositories.sort(
    (a, b) => (sort === 'name' ? 0 : newest(b) - newest(a)) || a.fullName.localeCompare(b.fullName)
  );
  const total = repositories.length;
  const start = (page - 1) * pageSize;
  return {
    repositories: repositories.slice(start, start + pageSize),
    counts,
    organizations: [...logins].sort(),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function loadBoard(params, signal) {
  if (apiService.getBoard) return apiService.getBoard(params, signal);
  const { data } = await apiService.getWorkflowRuns(1, Number.MAX_SAFE_INTEGER);
  return groupDemoRuns(data, params);
}

export function readPreference(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function savePreference(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Session-only preferences when storage is unavailable. */
  }
}
export function jobTotals(metrics, org) {
  if (!metrics) return null;
  return (org ? [metrics[org]] : Object.values(metrics)).reduce(
    (totals, record) => ({
      running: totals.running + (record?.inProgress || 0),
      queued: totals.queued + (record?.queued || 0),
    }),
    { running: 0, queued: 0 }
  );
}
