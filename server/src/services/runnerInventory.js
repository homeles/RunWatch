// Join a set of organization-local projections, not their numeric IDs. A group's
// enterprise identity is scoped by the operator's explicit organization mapping.
const sorted = (values) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
const lower = (value) => value.toLowerCase();
const strings = (values) =>
  Array.isArray(values) ? sorted(values.filter((x) => typeof x === 'string')) : null;
const known = (value) => (typeof value === 'boolean' ? value : null);
function common(values) {
  const [first] = values;
  return first != null && values.every((x) => JSON.stringify(x) === JSON.stringify(first)) ? first : null;
}

function policy(view, org) {
  const { group, self, hosted, repos } = view;
  return {
    org,
    id: group.id,
    visibility: group.visibility ?? null,
    allowsPublic:
      group.inherited_allows_public_repositories === false ? false : known(group.allows_public_repositories),
    workflowRestricted: known(group.restricted_to_workflows),
    workflows: strings(group.selected_workflows),
    repositoryCount: repos?.total ?? null,
    repositories: repos?.readable ? sorted(repos.items.map((repo) => repo.full_name).filter(Boolean)) : null,
    repositoriesPartial: repos?.partial ?? false,
    selfHostedKnown: !self.partial,
    hostedKnown: !hosted.partial,
  };
}

function createGroup(key, owner, scope, group) {
  return {
    key,
    name: group.name,
    owner,
    scope,
    isDefault: !!group.default,
    accessMode: 'observed',
    access: [],
    membersPartial: false,
    accessPartial: false,
    views: [],
    catalog: null,
  };
}

function finishGroup(source) {
  const { views, catalog, ...group } = source;
  const record = catalog?.group;
  if (record) {
    group.accessMode =
      record.visibility === 'all' ? 'all' : record.visibility === 'selected' ? 'selected' : 'observed';
    group.accessPartial = Boolean(catalog.orgs?.partial);
    const knownOrgs = new Set(group.access.map((row) => lower(row.org)));
    for (const { login } of catalog.orgs?.items || []) {
      if (!login || knownOrgs.has(lower(login))) continue;
      group.access.push({
        org: login,
        id: null,
        visibility: null,
        allowsPublic: null,
        workflowRestricted: null,
        workflows: null,
        repositoryCount: null,
        repositories: null,
        repositoriesPartial: true,
        selfHostedKnown: false,
        hostedKnown: false,
      });
      knownOrgs.add(lower(login));
    }
  }
  group.access.sort((a, b) => a.org.localeCompare(b.org));
  group.organizations = group.access.map((x) => x.org);
  group.workflowRestricted =
    known(record?.restricted_to_workflows) ?? common(group.access.map((x) => x.workflowRestricted));
  group.workflows = strings(record?.selected_workflows) ?? common(group.access.map((x) => x.workflows));
  group.allowsPublic =
    known(record?.allows_public_repositories) ??
    common(
      views.map((v) =>
        known(
          v.group.inherited
            ? v.group.inherited_allows_public_repositories
            : v.group.allows_public_repositories
        )
      )
    );
  group.networkConfigurationId =
    record?.network_configuration_id ?? common(views.map((v) => v.group.network_configuration_id));
  const sources = catalog ? [catalog, ...views] : views;
  group.selfHostedPartial = !sources.some((v) => !v.self.partial);
  group.hostedPartial = !sources.some((v) => !v.hosted.partial);
  group.membersPartial = group.selfHostedPartial || group.hostedPartial;
  group.accessPartial ||= group.access.some((x) => x.repositoriesPartial);
  return group;
}

function baseRunner(raw, context, kind) {
  const { scope, owner, repo, group, organizations } = context;
  const scopeId = group?.key ?? (repo ? `repo:${owner}/${repo}` : `org:${owner}`);
  return {
    key: `${kind}:${scopeId}:${raw.id}`,
    id: raw.id,
    name: raw.name,
    scope,
    owner,
    repo: repo ?? null,
    organizations,
    groupKey: group?.key ?? null,
    runnerGroup: group?.name ?? raw.runner_group_name ?? null,
    // The org-local ID has no meaning outside that organization's view.
    runnerGroupId: scope === 'enterprise' ? null : (group?.access[0]?.id ?? raw.runner_group_id ?? null),
  };
}
function normalize(raw, context, kind) {
  const base = baseRunner(raw, context, kind);
  if (kind === 'hosted')
    return {
      ...base,
      status: raw.status ?? 'Unknown',
      platform: raw.platform ?? null,
      maximumRunners: raw.maximum_runners ?? null,
      publicIpEnabled: known(raw.public_ip_enabled),
    };
  return {
    ...base,
    status: raw.status === 'offline' ? 'offline' : raw.busy ? 'busy' : 'idle',
    busy: !!raw.busy,
    os: raw.os ?? null,
    labels: (raw.labels ?? []).map((label) => label.name).filter(Boolean),
  };
}

export function buildInventory(snapshots, catalogs, mapping, warnings = new Set()) {
  const sources = new Map();
  const self = new Map();
  const hosted = new Map();
  const byOrg = new Map();
  let readable = false;
  const add = (item, context, kind = 'self') => {
    const runner = normalize(item, context, kind);
    const index = kind === 'hosted' ? hosted : self;
    const previous = index.get(runner.key);
    if (!previous || (!previous.busy && runner.busy)) index.set(runner.key, runner);
    return runner;
  };
  for (const catalog of catalogs) {
    if (catalog.groups.partial)
      warnings.add(
        `${catalog.enterprise}: enterprise catalog is incomplete. Check enterprise runner access.`
      );
    readable ||= catalog.groups.readable;
    for (const view of catalog.views) {
      const { group } = view;
      const key = `enterprise:${catalog.enterprise}:${lower(group.name)}`;
      const row = createGroup(key, catalog.enterprise, 'enterprise', group);
      row.catalog = view;
      sources.set(key, row);
    }
  }
  const repositoryWarnings = new Set();
  for (const snap of snapshots) {
    const { org, isOrg, direct, groups, views, repos, byRepo } = snap;
    readable ||= !!(groups?.readable || direct?.readable || byRepo.some((r) => r.readable));
    const local = { direct: new Map((direct?.items || []).map((r) => [r.id, r])), members: new Set() };
    byOrg.set(org, local);
    if (isOrg && groups?.partial) warnings.add(`${org}: runner group list is incomplete or unavailable.`);
    if (direct?.partial) warnings.add(`${org}: self-hosted runner list is incomplete or unavailable.`);
    if (repos.partial)
      repositoryWarnings.add(
        repos.readable
          ? `${org}: repository-level runner checks cover only the first ${repos.items.length} repositories. Group discovery is separate.`
          : `${org}: repository-level runner discovery unavailable.`
      );
    const skipped = byRepo.filter((r) => r.partial).length;
    if (skipped)
      repositoryWarnings.add(
        `${org}: repository-level runner checks incomplete for ${skipped} repositories.`
      );
    for (const view of views) {
      const { group } = view;
      const slug = mapping.get(lower(org));
      const key = group.inherited
        ? slug
          ? `enterprise:${slug}:${lower(group.name)}`
          : `inherited:${lower(org)}:${group.id}`
        : `org:${lower(org)}:${group.id}`;
      if (group.inherited && !slug)
        warnings.add('No enterprise mapping for some organizations. Their inherited groups remain separate.');
      if (!sources.has(key))
        sources.set(
          key,
          createGroup(
            key,
            group.inherited ? (slug ?? null) : org,
            group.inherited ? 'enterprise' : 'org',
            group
          )
        );
      const row = sources.get(key);
      row.access.push(policy(view, org));
      row.views.push({ ...view, org });
    }
  }
  const groups = [];
  for (const source of sources.values()) {
    const group = finishGroup(source);
    groups.push(group);
    const ctx = { scope: group.scope, owner: group.owner, group, organizations: group.organizations };
    for (const view of [...source.views, ...(source.catalog ? [source.catalog] : [])]) {
      const local = byOrg.get(view.org);
      for (const member of view.self.items) {
        local?.members.add(member.id);
        const direct = local?.direct.get(member.id);
        add(
          direct
            ? { ...member, busy: direct.busy ?? member.busy, status: direct.status ?? member.status }
            : member,
          ctx
        );
      }
      for (const member of view.hosted.items) add(member, ctx, 'hosted');
    }
    if (group.membersPartial || group.accessPartial)
      warnings.add('Some membership or policy details could not be fully loaded. See the affected groups.');
  }
  for (const { org, byRepo } of snapshots) {
    const local = byOrg.get(org);
    for (const runner of local.direct.values()) {
      if (local.members.has(runner.id)) continue;
      const group = groups.find((g) =>
        g.access.some((a) => a.org === org && a.id != null && a.id === runner.runner_group_id)
      );
      add(runner, {
        scope: group?.scope || 'org',
        owner: group ? group.owner : org,
        group,
        organizations: group?.organizations || [org],
      });
    }
    for (const repo of byRepo) {
      for (const runner of repo.items) {
        add(runner, { scope: 'repo', owner: repo.owner, repo: repo.name, organizations: [repo.owner] });
      }
    }
  }
  const order = (a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
  groups.sort(
    (a, b) => a.scope.localeCompare(b.scope) || Number(b.isDefault) - Number(a.isDefault) || order(a, b)
  );
  const coverage = {
    // A repository-lookup warning must not turn a confirmed empty group into an unknown one.
    groupsPartial: snapshots.some((s) => s.groups?.partial) || catalogs.some((c) => c.groups.partial),
    hostedPartial: groups.some((g) => g.hostedPartial) || snapshots.some((s) => s.groups?.partial),
    selfHostedPartial:
      groups.some((g) => g.selfHostedPartial) ||
      snapshots.some(
        (s) => s.direct?.partial || s.groups?.partial || s.repos.partial || s.byRepo.some((r) => r.partial)
      ),
    organizationCount: snapshots.filter((s) => s.isOrg && s.groups?.readable).length,
    enterpriseCount: catalogs.filter((c) => c.groups.readable).length,
    groupWarnings: [...warnings],
    warnings: [...warnings, ...repositoryWarnings],
    partial: warnings.size > 0 || repositoryWarnings.size > 0,
  };
  return {
    runners: [...self.values()].sort(order),
    hostedRunners: [...hosted.values()].sort(order),
    groups,
    coverage,
    readable,
  };
}
