export const runnerGroup = (runner) => runner.runnerGroup || 'Not reported';
export const groupFilterKey = (runner) =>
  runner.groupKey == null ? `name:${runnerGroup(runner)}` : `key:${runner.groupKey}`;

function organizationsFor(item) {
  return item.organizations ?? (item.scope !== 'enterprise' && item.owner ? [item.owner] : []);
}

// A scoped row should name the organization the viewer selected, even when it's not first in the list.
export function organizationPreview(organizations, org, limit = 2) {
  const names = organizations.slice(0, limit);
  if (organizations.length <= limit) return names.join(', ');
  const selected = organizations.find((name) => name.toLowerCase() === org?.toLowerCase());
  if (selected && !names.includes(selected)) names[limit - 1] = selected;
  return `${names.join(', ')} +${organizations.length - limit}`;
}

export function inOrganization(item, org) {
  return !org || organizationsFor(item).some((name) => name.toLowerCase() === org.toLowerCase());
}

// Older snapshots lack keys. A runner ID alone is not unique across scopes.
function uniqueRunners(rows) {
  const entries = new Map();
  for (const row of rows) {
    const key = row.key ?? JSON.stringify([row.scope, row.owner, row.repo, row.id ?? row.name]);
    const existing = entries.get(key);
    const organizations = [...new Set([...(existing?.organizations ?? []), ...organizationsFor(row)])];
    entries.set(key, { ...row, key, organizations });
  }
  return [...entries.values()];
}

// Join before applying an organization filter: the details show the whole group, not just one org's view.
export function prepareFleet(data) {
  const runners = uniqueRunners(data.runners ?? []);
  const hostedRunners = uniqueRunners(data.hostedRunners ?? []);
  const groups = new Map();
  for (const group of data.groups ?? []) {
    const policies = new Map((group.access ?? []).map((policy) => [policy.org, policy]));
    const organizations = [...new Set([...organizationsFor(group), ...policies.keys()])];
    const access = organizations.map((org) => policies.get(org) ?? { org });
    groups.set(group.key, { ...group, organizations, access, selfHosted: [], hosted: [] });
  }
  for (const runner of runners) groups.get(runner.groupKey)?.selfHosted.push(runner);
  for (const runner of hostedRunners) groups.get(runner.groupKey)?.hosted.push(runner);
  const organizations = [
    ...new Set([...runners, ...hostedRunners, ...groups.values()].flatMap(organizationsFor)),
  ];
  return {
    runners,
    hostedRunners,
    groups,
    organizations,
    hasGroups: Array.isArray(data.groups),
    hasHosted: Array.isArray(data.hostedRunners),
    cache: data.cache,
    coverage: data.coverage,
  };
}

export function groupScope(group) {
  const scope = group.scope === 'enterprise' ? 'Enterprise' : 'Organization';
  // Without a mapping, equally named inherited groups in different orgs must remain distinguishable.
  const owner =
    group.owner ||
    (group.organizations.length ? `visible in ${organizationPreview(group.organizations)}` : '');
  return owner ? `${scope} · ${owner}` : scope;
}

export function groupOptions(runners, groups) {
  const options = new Map();
  for (const runner of runners) {
    const group = groups.get(runner.groupKey);
    const label = group ? `${group.name} · ${groupScope(group)}` : runnerGroup(runner);
    options.set(groupFilterKey(runner), label);
  }
  return [...options].sort(([, a], [, b]) => a.localeCompare(b));
}

export function filterRunners(runners, { org, query = '', label = '', group, status }) {
  const search = query.trim().toLowerCase();
  const labelSearch = label.trim().toLowerCase();
  return runners.filter((runner) => {
    if (!inOrganization(runner, org)) return false;
    if (status && status !== 'all' && runner.status !== status) return false;
    if (group && groupFilterKey(runner) !== group) return false;
    const labels = runner.labels ?? [];
    if (labelSearch && !labels.some((name) => name.toLowerCase().includes(labelSearch))) return false;
    if (!search) return true;
    return [
      runner.name,
      runner.owner,
      ...organizationsFor(runner),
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
