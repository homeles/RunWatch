import { githubRepoUrl, isFailed } from '../../common/utils/runs';
import { failedStepNames, matchesStatus } from '../repository/repositoryData';

export function workflowUrl(repoName, workflowName, path) {
  const base = `${githubRepoUrl(repoName)}/actions`;
  const file = path?.match(/(?:^|\/)([^/]+\.ya?ml)(?:@.*)?$/i)?.[1];
  if (file) return `${base}/workflows/${encodeURIComponent(file)}`;
  return `${base}?query=${encodeURIComponent(`workflow:"${workflowName}"`)}`;
}

export function eventName(event) {
  if (!event) return '—';
  if (event === 'schedule') return 'Scheduled';
  if (event === 'workflow_dispatch') return 'Manual';
  return event[0].toUpperCase() + event.slice(1).replaceAll('_', ' ');
}

export const runLabel = (run) => `#${run.number ?? run.id}`;

export function filterRuns(items, { branch, status, event, query = '' }) {
  const search = query.trim().toLowerCase();
  return items.filter((item) => {
    const { run } = item;
    if (branch && run.head_branch !== branch) return false;
    if (event && run.event !== event) return false;
    if (!matchesStatus(run, status)) return false;
    if (!search) return true;
    const fields = [runLabel(run), run.id, ...(run.labels || []), ...failedStepNames(item)];
    return fields.some((value) => String(value).toLowerCase().includes(search));
  });
}

// Inputs are newest first. Ties favor the step with the most recent occurrence.
// Keep that occurrence for the link, even when a newer run has since passed.
export function failureSignal(items) {
  const steps = new Map();
  let latestFailure;
  for (const item of items) {
    if (!isFailed(item.run)) continue;
    const names = failedStepNames(item);
    if (!latestFailure) latestFailure = { item, name: names.values().next().value, count: 1 };
    for (const name of names) {
      if (!steps.has(name)) steps.set(name, { item, name, count: 0 });
      steps.get(name).count++;
    }
  }
  let signal = latestFailure;
  for (const step of steps.values()) {
    if (step.count > signal.count) signal = step;
  }
  return signal;
}

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return values.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Use whole seconds, minutes, hours or days for ticks, with space above the tallest bar.
export function durationScale(peakMs) {
  const units = [
    [86400000, 'd'],
    [3600000, 'h'],
    [60000, 'm'],
    [1000, 's'],
  ];
  const [unit, suffix] = units.find(([ms]) => peakMs >= 4 * ms) || units[3];
  const target = peakMs / (4 * unit);
  const step = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60].find((n) => n >= target) || Math.ceil(target);
  const limit = Math.max(peakMs * 1.08, step * unit * 3.5);
  const ticks = [0, 1, 2, 3].map((i) => ({ ms: i * step * unit, label: `${i * step}${suffix}` }));
  return { ticks, limit };
}
