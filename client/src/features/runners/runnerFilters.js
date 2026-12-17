export const runnerGroup = (runner) => runner.runnerGroup || 'Default';

export function filterRunners(runners, { org, query = '', label = '', group, status }) {
  const search = query.trim().toLowerCase();
  const labelSearch = label.trim().toLowerCase();
  return runners.filter((runner) => {
    if (org && runner.owner?.toLowerCase() !== org.toLowerCase()) return false;
    if (status && status !== 'all' && runner.status !== status) return false;
    if (group && runnerGroup(runner) !== group) return false;
    const labels = runner.labels ?? [];
    if (labelSearch && !labels.some((name) => name.toLowerCase().includes(labelSearch))) return false;
    if (!search) return true;
    return [
      runner.name,
      runner.owner,
      runner.repo,
      runner.os,
      runnerGroup(runner),
      ...labels,
      runner.activeJob?.workflowName,
      runner.activeJob?.jobName,
    ].some((value) => value?.toLowerCase().includes(search));
  });
}

export function countRunners(runners) {
  const idle = runners.filter((runner) => runner.status === 'idle').length;
  const busy = runners.filter((runner) => runner.status === 'busy').length;
  const offline = runners.filter((runner) => runner.status === 'offline').length;
  return { total: runners.length, idle, busy, offline, online: idle + busy };
}
