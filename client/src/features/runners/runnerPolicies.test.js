import {
  organizationAccess,
  policyUrl,
  publicAccess,
  repositoryAccess,
  repositorySummary,
  workflowAccess,
} from './runnerPolicies';

test('connected organizations are evidence of visibility, not a complete allow list', () => {
  const group = { scope: 'enterprise', organizations: ['Alpha', 'Beta'], accessMode: 'observed' };
  expect(organizationAccess(group)).toBe('Visible in 2 connected organizations');
  expect(organizationAccess({ ...group, accessMode: 'all' })).toBe('All organizations');
  expect(organizationAccess({ ...group, accessMode: 'selected', accessPartial: true })).toMatch(
    /Partial access data/
  );
  expect(organizationAccess({ ...group, accessMode: 'selected' })).toBe('2 selected organizations');
});

test('distinguishes empty, incomplete, unavailable and unrestricted repository and workflow policies', () => {
  const selected = { visibility: 'selected' };
  expect(repositoryAccess({ visibility: 'all' })).toBe('All eligible repositories');
  expect(
    repositorySummary([
      { ...selected, repositories: ['Alpha/demo'] },
      { ...selected, repositories: ['Beta/demo'] },
    ])
  ).toBe('Selected per organization');
  expect(repositoryAccess({ visibility: 'private' })).toBe('Private repositories');
  expect(repositoryAccess({ ...selected, repositories: [] })).toBe('No repositories selected');
  expect(repositoryAccess({ ...selected, repositories: null, repositoryCount: 0 })).toBe(
    'No repositories selected'
  );
  expect(repositoryAccess({ ...selected, repositories: null })).toMatch(/unavailable/);
  expect(
    repositoryAccess({
      ...selected,
      repositories: ['Alpha/demo'],
      repositoryCount: 6,
      repositoriesPartial: true,
    })
  ).toBe('Showing 1 of 6 selected repositories');
  expect(publicAccess(false)).toBe('Public repositories excluded');
  expect(publicAccess(null)).toMatch(/unavailable/);
  expect(workflowAccess({ workflowRestricted: true, workflows: null })).toMatch(/unavailable/);
  expect(workflowAccess({ workflowRestricted: true, workflows: [] })).toBe('No workflows selected');
  expect(workflowAccess({ workflowRestricted: false })).toBe('No workflow restriction');
});

test('links only recognized GitHub repo and workflow names, keeping branch names and extensions', () => {
  const file = 'Alpha/demo/.github/workflows/ci.yaml';
  expect(policyUrl('Alpha/demo')).toBe('https://github.com/Alpha/demo');
  expect(policyUrl(`${file}@refs/heads/team/build`, true)).toBe(
    'https://github.com/Alpha/demo/blob/team/build/.github/workflows/ci.yaml'
  );
  expect(policyUrl(file, true)).toBe('https://github.com/Alpha/demo/actions/workflows/ci.yaml');
  expect(policyUrl(`${file}@../../other`, true)).toBeNull();
  expect(policyUrl('https://example.test/project')).toBeNull();
  expect(policyUrl('Alpha/..')).toBeNull();
});
