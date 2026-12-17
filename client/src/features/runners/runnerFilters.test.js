import { countRunners, filterRunners } from './runnerFilters';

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
  expect(filterRunners(runners, { query: 'LINUX', label: 'arm', group: 'Default', status: 'idle' })).toEqual([
    runners[0],
  ]);
  expect(filterRunners(runners, { query: 'unit', status: 'all', group: 'CI' })).toEqual([runners[1]]);
  expect(filterRunners(runners, { query: ' web ' })).toEqual([runners[2]]);
  expect(filterRunners(runners, { label: 'linux', group: 'Default', status: 'offline' })).toEqual([]);
});
