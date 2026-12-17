import {
  countRunners,
  filterRunners,
  groupFilterKey,
  groupOptions,
  organizationPreview,
  prepareFleet,
  runnerGroup,
} from './runnerFilters';

const runners = [
  { owner: 'One', name: 'build', labels: ['Linux', 'ARM64'], status: 'idle' },
  {
    owner: 'One',
    name: 'test',
    labels: ['Linux', 'X64'],
    runnerGroup: 'CI',
    status: 'busy',
    activeJob: { jobName: 'Unit' },
  },
  { owner: 'One', repo: 'website', name: 'preview', status: 'offline' },
  { owner: 'one-other', name: 'build', labels: ['Linux'], status: 'busy' },
];

test('capacity is scoped by exact owner and online includes idle and busy runners', () => {
  const scoped = filterRunners(runners, { org: 'one' });
  expect(countRunners(scoped)).toEqual({ total: 3, online: 2, idle: 1, busy: 1, offline: 1 });
  expect(countRunners(filterRunners(scoped, { status: 'idle' })).total).toBe(1);
  expect(countRunners(scoped).total).toBe(3);
});

test('combines case-insensitive label search with status, group and partial label filters', () => {
  expect(
    filterRunners(runners, {
      query: 'LINUX',
      label: 'arm',
      group: groupFilterKey(runners[0]),
      status: 'idle',
    })
  ).toEqual([runners[0]]);
  expect(filterRunners(runners, { query: 'unit', status: 'all', group: groupFilterKey(runners[1]) })).toEqual(
    [runners[1]]
  );
  expect(filterRunners(runners, { query: ' web ' })).toEqual([runners[2]]);
  expect(
    filterRunners(runners, { label: 'linux', group: groupFilterKey(runners[0]), status: 'offline' })
  ).toEqual([]);
});

test('unreported memberships stay separate from real default groups, including older payloads', () => {
  const fleet = prepareFleet({ runners: [...runners, { id: 42, owner: 'One', runnerGroup: 'Default' }] });
  expect(fleet.hasGroups).toBe(false);
  expect(fleet.hasHosted).toBe(false);
  expect(runnerGroup(runners[0])).not.toBe('Default');
  expect(filterRunners(fleet.runners, { query: 'Default' }).map((r) => r.id)).toEqual([42]);
  expect(filterRunners(fleet.runners, { org: 'One' })).toHaveLength(4);
});

test('merge duplicate observations by opaque key, not display name, ID, or first organization', () => {
  const shared = {
    key: 'shared',
    name: 'Default',
    scope: 'enterprise',
    owner: 'Cloud',
    organizations: ['One', 'Two'],
  };
  const local = { key: 'local', name: 'Default', scope: 'org', owner: 'One' };
  const member = { ...shared, id: 1, name: 'worker', key: 'vm:01', groupKey: shared.key, status: 'idle' };
  const fleet = prepareFleet({
    groups: [local, shared, { key: 'empty', scope: 'org', owner: 'Three' }],
    runners: [
      { ...member, organizations: ['One'] },
      { ...member, organizations: ['Two'] },
      { ...member, key: 'vm:02', groupKey: local.key, organizations: ['One'] },
    ],
    hostedRunners: [{ ...member, key: 'cloud:01', status: 'Ready' }],
  });
  expect(fleet.organizations).toEqual(['One', 'Two', 'Three']);
  expect(countRunners(fleet.runners).total).toBe(2);
  const filtered = filterRunners(fleet.runners, { org: 'TWO' });
  expect(filtered).toHaveLength(1);
  expect(filterRunners(fleet.runners, { query: 'two' })).toEqual(filtered);
  expect(filterRunners(fleet.runners, { org: 'Cloud' })).toEqual([]);
  expect(filterRunners(fleet.runners, { group: groupFilterKey(member) })).toEqual(filtered);
  expect(fleet.groups.get('shared').selfHosted).toEqual(filtered);
  expect(fleet.groups.get('shared').hosted).toEqual(fleet.hostedRunners);
  expect(fleet.groups.get('empty').selfHosted).toEqual([]);
  expect(groupOptions(fleet.runners, fleet.groups).map(([, name]) => name)).toEqual([
    'Default · Enterprise · Cloud',
    'Default · Organization · One',
  ]);
});

test('keep the selected organization visible when a shared row only has room to preview a few names', () => {
  const orgs = ['Alpha', 'Beta', 'Gamma'];
  expect(organizationPreview(orgs, 'gamma', 1)).toBe('Gamma +2');
  expect(organizationPreview(orgs, 'Gamma')).toBe('Alpha, Gamma +1');
  expect(organizationPreview(orgs)).toBe('Alpha, Beta +1');
});
