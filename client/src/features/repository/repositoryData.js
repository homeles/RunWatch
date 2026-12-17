import { durationMs, isFailed, statusKey } from '../../common/utils/runs';

const startTime = (item) => Date.parse(item?.run?.created_at) || 0;

// The API can also return workflow metadata without a run, e.g. before its first execution.
export function repositoryRuns(records) {
  return records
    .filter((item) => item.run?.id != null)
    .sort((a, b) => startTime(b) - startTime(a) || b.run.id - a.run.id);
}

export function outcomes(items) {
  let passed = 0;
  let failed = 0;
  for (const { run } of items) {
    if (statusKey(run) === 'success') passed++;
    else if (isFailed(run)) failed++;
  }
  return { passed, failed, decided: passed + failed };
}

export function runMetrics(items, now = Date.now()) {
  const week = 7 * 86400000;
  const durations = [];
  const recent = [];
  const prior = [];
  for (const item of items) {
    if (!isFailed(item.run) && statusKey(item.run) !== 'success') continue;
    const ms = durationMs(item);
    if (ms != null) durations.push(ms);
    const age = now - startTime(item);
    if (age >= 0 && age < week) recent.push(item);
    else if (age >= week && age < 2 * week) prior.push(item);
  }
  durations.sort((a, b) => a - b);
  const average = durations.length ? durations.reduce((sum, ms) => sum + ms, 0) / durations.length : null;
  const p95 = durations[Math.ceil(durations.length * 0.95) - 1] ?? null;
  const delta = outcomes(recent).failed / recent.length - outcomes(prior).failed / prior.length;
  const trend = !Number.isFinite(delta)
    ? '—'
    : delta < -0.05
      ? 'Improving'
      : delta > 0.05
        ? 'Worsening'
        : 'Stable';
  return { average, p95, trend };
}

// A matrix can report the same failing step in multiple jobs in a single run.
export function failedStepNames(item) {
  const names = new Set();
  if (isFailed(item.run)) {
    for (const job of item.jobs || []) {
      for (const step of job.steps || []) {
        if (isFailed(step) && step.name?.trim()) names.add(step.name.trim());
      }
    }
  }
  return names;
}

export function workflowRows(items, workflows = []) {
  const groups = new Map();
  const add = ({ name, path }) => {
    if (!groups.has(name)) groups.set(name, { name, path, items: [] });
    const group = groups.get(name);
    if (!group.path) group.path = path;
    return group;
  };
  for (const workflow of workflows || []) if (workflow.name) add(workflow);
  for (const item of items) add(item.workflow || {}).items.push(item);
  return Array.from(groups.values(), (group) => {
    const latest = group.items[0];
    const failure = group.items.find((item) => isFailed(item.run));
    return {
      ...group,
      path: latest?.workflow?.path || group.path,
      latest,
      failure,
      step: failure && failedStepNames(failure).values().next().value,
      ...outcomes(group.items),
    };
  });
}

export function matchesStatus(run, status) {
  return !status || (status === 'failure' ? isFailed(run) : statusKey(run) === status);
}

export function filterWorkflows(rows, { query = '', status, sort }) {
  const search = query.trim().toLowerCase();
  const rate = (row) => (row.decided ? row.passed / row.decided : Infinity);
  return rows
    .filter(
      (row) =>
        matchesStatus(row.latest?.run, status) &&
        `${row.name || ''} ${row.path || ''}`.toLowerCase().includes(search)
    )
    .sort((a, b) => {
      if (sort === 'name') return (a.name || '').localeCompare(b.name || '');
      if (sort === 'runs' && a.items.length !== b.items.length) return b.items.length - a.items.length;
      if (sort === 'failures' && a.failed !== b.failed) return b.failed - a.failed;
      if (sort === 'rate' && rate(a) !== rate(b)) return rate(a) - rate(b);
      return startTime(b.latest) - startTime(a.latest);
    });
}

export function pageOf(rows, requested, size) {
  const page = Math.max(1, Math.min(Math.floor(Number(requested)) || 1, Math.ceil(rows.length / size)));
  return { page, visible: rows.slice((page - 1) * size, page * size) };
}
