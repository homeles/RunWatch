import { organizations } from './mockData';

const orgs = organizations.map(({ account }) => account.login);
function group(name, owner, rules, workflows = []) {
  const scope = owner === 'acme' ? 'enterprise' : 'org';
  const policy = { allowsPublic: false, workflowRestricted: workflows.length > 0, workflows };
  const access = Object.entries(rules).map(([org, repositories]) => ({
    org,
    visibility: repositories ? 'selected' : 'all',
    repositories,
    repositoryCount: repositories?.length,
    ...policy,
  }));
  return {
    name,
    owner,
    key: `${scope}:${owner}:${name.toLowerCase()}`,
    scope,
    access,
    organizations: Object.keys(rules),
    accessMode: 'observed',
    ...policy,
  };
}
const shared = group('Default', 'acme', {
  'acme-cloud': null,
  'acme-mobile': ['acme-mobile/client'],
  'acme-platform': null,
});
const local = orgs.map((org) => group('Default', org, { [org]: null }));
const large = group('Large Linux', 'acme', { 'acme-cloud': ['acme-cloud/web-platform'] });
const release = group(
  'Release',
  'acme',
  { 'acme-cloud': ['acme-cloud/web-platform'], 'acme-platform': ['acme-platform/billing'] },
  [
    'acme-cloud/web-platform/.github/workflows/deploy-production.yml@main',
    'acme-platform/billing/.github/workflows/deploy.yml@main',
  ],
);
function member(group, id, name, status, os, labels) {
  return {
    id,
    key: `${group.key}:${id}`,
    groupKey: group.key,
    runnerGroup: group.name,
    organizations: group.organizations,
    scope: group.scope,
    owner: group.owner,
    name,
    status,
    os,
    labels,
  };
}
export function demoFleet(rows) {
  const live = rows.find(
    (x) =>
      x.run.status === 'in_progress' &&
      x.jobs.some((j) => j.runner_name === 'linux-ci-01' && j.status === 'in_progress'),
  );
  const linux = member(local[0], 1, 'linux-ci-01', live ? 'busy' : 'idle', 'Linux', [
    'self-hosted',
    'linux',
    'x64',
  ]);
  if (live)
    linux.activeJob = {
      workflowRunId: live.run.id,
      repository: live.repository.fullName,
      workflowName: live.workflow.name,
      jobName: 'test',
    };
  return {
    cache: { ttlMs: 120000, ageMs: 0 },
    groups: [shared, release, large, ...local],
    runners: [
      linux,
      member(shared, 2, 'macOS-build-01', 'idle', 'macOS', ['self-hosted', 'macOS', 'arm64']),
      member(local[2], 3, 'windows-build-01', 'offline', 'Windows', ['self-hosted', 'windows', 'x64']),
      member(release, 4, 'release-01', 'idle', 'Linux', ['self-hosted', 'linux', 'release']),
    ],
    hostedRunners: [
      { ...member(large, 5, 'Ubuntu-XL', 'Ready', 'Linux', []), platform: 'linux-x64', maximumRunners: 10 },
    ],
  };
}
