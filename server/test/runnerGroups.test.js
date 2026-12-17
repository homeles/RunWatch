import assert from 'node:assert/strict';
import test from 'node:test';
import { discoverFleet, enterpriseMap } from '../src/services/runnerDiscovery.js';
import { fleetCache, matchActiveJobs } from '../src/services/runnerService.js';

const orgs = ['acme-ios', 'acme-pay', 'acme-web'];
const env = { RUNWATCH_RUNNER_ENTERPRISES: JSON.stringify({ acme: orgs }) };
const defaultGroup = {
  name: 'Default',
  default: true,
  allows_public_repositories: false,
  visibility: 'all',
  restricted_to_workflows: false,
  selected_workflows: [],
};
const shared = {
  id: 27,
  name: 'Mac builder',
  labels: [{ name: 'arm64' }],
  os: 'macOS',
  status: 'online',
  busy: false,
};
const hosted = {
  id: 27,
  name: 'Large Linux',
  status: 'Ready',
  runner_group_id: 45,
  maximum_runners: 8,
  public_ip_enabled: false,
  public_ips: [{ prefix: 'not-for-display' }],
};
const policy = {
  name: 'Restricted',
  id: 12,
  inherited: true,
  visibility: 'selected',
  restricted_to_workflows: true,
  selected_workflows: [
    'acme-ios/app/.github/workflows/build.yml@main',
    'acme-ios/app/.github/workflows/test.yml@main',
  ],
  inherited_allows_public_repositories: false,
  allows_public_repositories: true,
};
function response(field, items, total_count = items.length) {
  return { data: { [field]: items, total_count } };
}
function fakeClient(handler) {
  return {
    request: async (route, params) => {
      assert.match(route, /^GET /);
      assert.equal(params.per_page, 100);
      const result = await handler(route, params);
      if (!result) throw new Error(`Unexpected route ${route}`);
      return result;
    },
  };
}
function setup(extra = () => undefined, names = orgs) {
  const deliveries = [];
  const installations = names.map((login, id) => ({ id: id + 1, account: { type: 'Organization', login } }));
  const createClient = async (id) => {
    if (!id) return { installations };
    return {
      app: fakeClient((route, params) => {
        deliveries.push({ route, params });
        const result = extra(route, params, id);
        if (result) return result;
        const localId = id === 3 ? 9 : 3;
        if (route.endsWith('/installation/repositories')) return response('repositories', []);
        if (route.endsWith('/actions/runner-groups'))
          return response('runner_groups', [
            { ...defaultGroup, id: 1, inherited: false },
            {
              ...defaultGroup,
              id: localId,
              inherited: true,
              inherited_allows_public_repositories: false,
              visibility: id === 3 ? 'selected' : 'all',
            },
            { ...policy, id: localId + 1 },
            ...(id === 2 ? [{ id: 7, name: 'Hosted', inherited: true, visibility: 'all' }] : []),
          ]);
        if (route.endsWith('/actions/runners')) return response('runners', []);
        if (route.endsWith('/hosted-runners'))
          return response('runners', params.runner_group_id === 7 ? [hosted] : []);
        if (route.endsWith('/runners'))
          return response('runners', params.runner_group_id === localId ? [shared] : []);
        if (route.endsWith('/repositories'))
          return response(
            'repositories',
            params.runner_group_id === 9 ? [{ full_name: 'acme-web/portal' }] : []
          );
      }),
    };
  };
  return { createClient, deliveries };
}

test('a shared enterprise runner appears once with all three orgs despite different local group IDs', async () => {
  const { createClient } = setup();
  const fleet = await discoverFleet({ createClient, env });
  assert.equal(fleet.readable, true);
  assert.equal(fleet.coverage.organizationCount, 3);
  assert.equal(fleet.runners.length, 1);
  const [runner] = fleet.runners;
  assert.deepEqual(runner.organizations, orgs);
  assert.equal(runner.owner, 'acme');
  assert.equal(runner.scope, 'enterprise');
  const group = fleet.groups.find((g) => g.key === runner.groupKey);
  assert.equal(group.accessMode, 'observed');
  assert.deepEqual(
    group.access.map((a) => a.id),
    [3, 3, 9]
  );
  assert.equal(group.access[0].visibility, 'all');
  assert.deepEqual(group.access[2].repositories, ['acme-web/portal']);
  assert.equal(group.allowsPublic, false);
  assert.equal(fleet.groups.filter((g) => g.name === 'Default').length, 4);
  assert.equal(fleet.groups.filter((g) => g.scope === 'org').length, 3);
  const restricted = fleet.groups.find((g) => g.name === 'Restricted');
  assert.deepEqual(restricted.workflows, policy.selected_workflows.slice().sort());
  assert.equal(restricted.access[0].repositoryCount, 0);
  assert.equal(restricted.access[0].allowsPublic, false);
  assert.equal(fleet.hostedRunners.length, 1);
  assert.equal(fleet.hostedRunners[0].status, 'Ready');
  assert.equal(fleet.hostedRunners[0].maximumRunners, 8);
  assert.notEqual(fleet.hostedRunners[0].key, runner.key);
  assert.deepEqual(fleet.hostedRunners[0].organizations, ['acme-pay']);
  assert.ok(!JSON.stringify(fleet).includes('not-for-display'));
});

test('unknown or distinct tenants and unrelated local groups are not merged by ID or name', async () => {
  const { createClient } = setup();
  const fleet = await discoverFleet({ createClient, env: {} });
  assert.equal(fleet.runners.length, 3);
  assert.ok(fleet.runners.every((r) => r.owner === null && r.organizations.length === 1));
  assert.equal(new Set(fleet.runners.map((r) => r.key)).size, 3);
  const mapped = await discoverFleet({
    createClient,
    env: { RUNWATCH_RUNNER_ENTERPRISES: JSON.stringify({ east: orgs.slice(0, 2), west: orgs.slice(2) }) },
  });
  assert.equal(mapped.runners.length, 2);
  assert.equal(mapped.groups.filter((g) => g.scope === 'org').length, 3);
  assert.throws(() => enterpriseMap('{"east":["one"],"west":["ONE"]}'));
  assert.throws(() => enterpriseMap('{"test":["not/an/org"]}'));
});

test('empty and inaccessible are distinct; a denied installation does not mask another', async () => {
  const { createClient } = setup((route, params, id) => {
    if (
      id === 1 ||
      route.endsWith('/hosted-runners') ||
      (route.endsWith('/repositories') && params.runner_group_id === 9)
    )
      throw new Error('not for the API');
  });
  const fleet = await discoverFleet({ createClient, env });
  assert.equal(fleet.readable, true);
  assert.equal(fleet.coverage.organizationCount, 2);
  assert.equal(fleet.coverage.partial, true);
  assert.ok(!JSON.stringify(fleet).includes('not for the API'));
  const g = fleet.groups.find((g) => g.key === fleet.runners[0].groupKey);
  assert.equal(g.membersPartial, true);
  assert.equal(g.accessPartial, true);
  assert.equal(g.access.at(-1).repositories, null);
  assert.equal(g.access.at(-1).repositoryCount, null);
  assert.equal(g.access.at(-1).repositoriesPartial, true);
});

test('direct runner fallback, group pagination, and repository-local registrations are preserved', async () => {
  const { createClient, deliveries } = setup(
    (route, params) => {
      if (route.endsWith('/actions/runner-groups'))
        return response(
          'runner_groups',
          [{ ...defaultGroup, id: params.page, name: 'Group ' + params.page }],
          2
        );
      if (route.endsWith('/actions/runners') && route.includes('{org}')) return response('runners', [shared]);
      if (route.endsWith('/installation/repositories'))
        return response('repositories', [{ owner: { login: 'acme-ios' }, name: 'mobile' }]);
      if (route.includes('/repos/')) return response('runners', [{ ...shared, name: 'Local' }]);
      if (route.endsWith('/runners') && params.runner_group_id === 2) throw new Error('Group read denied');
    },
    ['acme-ios']
  );
  const fleet = await discoverFleet({ createClient, env });
  assert.equal(fleet.groups.length, 2);
  assert.equal(fleet.runners.length, 2);
  assert.equal(fleet.runners.find((x) => x.scope === 'repo').repo, 'mobile');
  assert.equal(fleet.runners.find((x) => x.scope === 'org').groupKey, null);
  assert.ok(deliveries.some((x) => x.params.page === 2));
  assert.equal(fleet.groups[1].membersPartial, true);
});

test('optional enterprise read adds unshared groups, selected access and hosted runners without counting twice', async () => {
  const { createClient } = setup();
  const catalogClient = fakeClient((route, params) => {
    if (route.endsWith('/runner-groups'))
      return response('runner_groups', [
        { ...defaultGroup, id: 1, visibility: 'selected' },
        { id: 45, name: 'Hosted', visibility: 'selected' },
        { id: 50, name: 'Unshared', visibility: 'selected' },
        { ...policy, id: 65, visibility: 'all' },
      ]);
    if (route.endsWith('/organizations'))
      return response(
        'organizations',
        (params.runner_group_id === 1
          ? [...orgs, 'other']
          : params.runner_group_id === 45
            ? ['acme-pay']
            : []
        ).map((login) => ({ login }))
      );
    if (route.endsWith('/hosted-runners')) return response('runners', [hosted]);
    if (route.endsWith('/runners')) return response('runners', params.runner_group_id === 1 ? [shared] : []);
  });
  const fleet = await discoverFleet({
    createClient,
    env: { ...env, RUNWATCH_ENTERPRISE_TOKEN_FILE: 'fixture' },
    catalogClient,
  });
  assert.equal(fleet.coverage.enterpriseCount, 1);
  assert.equal(fleet.runners.length, 1);
  assert.equal(fleet.hostedRunners.length, 1);
  const group = fleet.groups.find((x) => x.key === fleet.runners[0].groupKey);
  assert.equal(group.accessMode, 'selected');
  assert.deepEqual(group.organizations, [...orgs, 'other']);
  assert.equal(group.access[3].visibility, null);
  assert.equal(fleet.groups.find((x) => x.name === 'Restricted').accessMode, 'all');
  const empty = fleet.groups.find((x) => x.name === 'Unshared');
  assert.deepEqual(empty.organizations, []);
  assert.equal(empty.membersPartial, false);
});

test('matching a busy job uses accessible orgs and runner IDs instead of the first matching name', () => {
  const runner = { id: 3, name: 'build', status: 'busy', scope: 'enterprise', organizations: ['One', 'Two'] };
  const build = (name, id) => ({
    repository: { fullName: `${name}/app` },
    run: { id: 111 },
    jobs: [{ status: 'in_progress', runner_name: 'build', runner_id: id, name: 'tests' }],
  });
  const [match] = matchActiveJobs([runner], [build('Elsewhere', 3), build('One', 2), build('Two', 3)]);
  assert.equal(match.activeJob.repository, 'Two/app');
});

test('multiple tabs share an in-flight read, and refresh invalidates cached inventory', async () => {
  let n = 0;
  const cache = fleetCache(async () => ({ n: ++n }));
  const [a, b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(a, b);
  assert.equal((await cache.get()).n, 1);
  assert.equal(cache.info().valid, true);
  cache.invalidate();
  assert.equal((await cache.get()).n, 2);
});

test('a denied enterprise catalog does not replace observed group policies with empty access', async () => {
  const { createClient } = setup();
  const catalogClient = fakeClient(() => {
    throw new Error('denied');
  });
  const fleet = await discoverFleet({
    createClient,
    env: { ...env, RUNWATCH_ENTERPRISE_TOKEN_FILE: 'fixture' },
    catalogClient,
  });
  assert.equal(fleet.coverage.enterpriseCount, 0);
  assert.equal(fleet.coverage.partial, true);
  assert.deepEqual(fleet.runners[0].organizations, orgs);
  assert.equal(fleet.groups.find((x) => x.key === fleet.runners[0].groupKey).accessMode, 'observed');
});

test('an inaccessible selected-organization list is not an empty grant', async () => {
  const { createClient } = setup();
  const catalogClient = fakeClient((route) => {
    if (route.endsWith('/runner-groups'))
      return response('runner_groups', [{ id: 9, name: 'Private pool', visibility: 'selected' }]);
    if (route.endsWith('/organizations')) throw new Error('no access');
    return response('runners', []);
  });
  const fleet = await discoverFleet({
    createClient,
    env: { ...env, RUNWATCH_ENTERPRISE_TOKEN_FILE: 'fixture' },
    catalogClient,
  });
  const group = fleet.groups.find((g) => g.name === 'Private pool');
  assert.equal(group.accessMode, 'selected');
  assert.equal(group.accessPartial, true);
});

test('large repo lists stay bounded but all pages of group members and selected repositories are read', async () => {
  const { createClient, deliveries } = setup(
    (route, params) => {
      if (route === 'GET /installation/repositories')
        return response(
          'repositories',
          Array.from({ length: 100 }, (_, i) => ({ name: `repo-${i}`, owner: { login: orgs[0] } })),
          30000
        );
      if (route.includes('/repos/')) return response('runners', []);
      if (route.endsWith('/repositories'))
        return response('repositories', [{ full_name: `${orgs[0]}/page-${params.page}` }], 2);
      if (route.endsWith('/runners') && params.runner_group_id === 3)
        return response('runners', [{ ...shared, id: params.page }], 2);
    },
    [orgs[0]]
  );
  const fleet = await discoverFleet({ createClient, env });
  assert.equal(deliveries.filter((x) => x.route.includes('/repos/')).length, 100);
  assert.equal(fleet.runners.length, 2);
  assert.equal(fleet.coverage.groupsPartial, false);
  assert.equal(fleet.groups.find((g) => g.name === 'Restricted').access[0].repositories.length, 2);
  assert.ok(fleet.coverage.warnings.some((s) => s.includes('first 100')));
});
