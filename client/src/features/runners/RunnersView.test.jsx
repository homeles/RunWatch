import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import apiService from '../../api/apiService';
import { OrgProvider } from '../../common/context/OrgContext';
import RunnersView from './RunnersView';

// Jest 27 cannot resolve the react-router/dom subpath re-exported by react-router-dom v7.
jest.mock('react-router-dom', () => {
  global.TextEncoder = require('util').TextEncoder;
  return jest.requireActual('react-router');
});
jest.mock('../../api/apiService', () => ({
  getOrganizations: jest.fn(),
  getRunnersStatus: jest.fn(),
  getRunners: jest.fn(),
  invalidateRunnerCache: jest.fn(),
}));

const group = {
  key: 'shared:group +/1&2',
  name: 'Default',
  scope: 'enterprise',
  owner: null,
  organizations: ['Alpha', 'Beta'],
  accessMode: 'observed',
  allowsPublic: false,
  access: [
    {
      org: 'Alpha',
      id: 8,
      visibility: 'selected',
      repositories: ['Alpha/demo'],
      workflowRestricted: true,
      workflows: ['Alpha/demo/.github/workflows/test.yml@refs/heads/main'],
    },
    { org: 'Beta', id: 11, visibility: 'private', allowsPublic: false, workflowRestricted: false },
  ],
};
const runner = {
  key: 'worker:1/2',
  name: 'Build machine',
  scope: 'enterprise',
  organizations: group.organizations,
  groupKey: group.key,
  runnerGroup: group.name,
  status: 'idle',
  labels: ['x64'],
};
const snapshot = {
  runners: [runner],
  hostedRunners: [
    {
      ...runner,
      key: 'hosted&1',
      name: 'Large build',
      status: 'Ready',
      platform: 'Linux',
      maximumRunners: 5,
      publicIpEnabled: false,
    },
  ],
  groups: [group],
  coverage: { enterpriseCount: 0, partial: false },
};

function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}
function show(url, data = snapshot) {
  apiService.getOrganizations.mockResolvedValue({ data: [] });
  apiService.getRunnersStatus.mockResolvedValue({ available: true });
  apiService.getRunners.mockResolvedValue(data);
  render(
    <MemoryRouter initialEntries={[url]}>
      <OrgProvider>
        <RunnersView />
        <Back />
      </OrgProvider>
    </MemoryRouter>
  );
}

test('drill down from a scoped runner, see every policy, follow both member types and go back without refetching', async () => {
  show('/runners?org=Beta');
  const fleet = await screen.findByRole('table', { name: 'Runner inventory' });
  const link = within(fleet).getByRole('link', { name: 'Default · Enterprise · visible in Alpha, Beta' });
  expect(link.getAttribute('href')).toBe('/runners?view=groups&org=Beta&group=shared%3Agroup+%2B%2F1%262');
  fireEvent.click(link);
  expect(await screen.findByText('Selected scope')).toBeTruthy();
  expect(screen.getByText('Visible in 2 connected organizations')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Alpha/demo' }).getAttribute('href')).toBe(
    'https://github.com/Alpha/demo'
  );
  expect(screen.getByRole('link', { name: /test.yml/ })).toBeTruthy();
  expect(screen.getByText('Private repositories')).toBeTruthy();
  const hosted = screen.getByRole('link', { name: /Large build/ });
  expect(hosted.getAttribute('href')).toBe('/runners?org=Beta&runner=hosted%261');
  fireEvent.click(hosted);
  expect(await screen.findByText(/Public IP: Disabled/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  fireEvent.click(await screen.findByRole('link', { name: /Build machine/ }));
  expect(await screen.findByText('Organizations: Alpha, Beta')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Details for Build machine' }).getAttribute('aria-expanded')).toBe(
    'true'
  );
  expect(apiService.getRunners).toHaveBeenCalledTimes(1);
});

test('expired group links are dismissible and unknown membership is not an empty roster', async () => {
  show('/runners?view=groups&org=Beta&group=gone', {
    ...snapshot,
    runners: [],
    hostedRunners: [],
    groups: [{ ...group, membersPartial: true }],
  });
  const dismiss = await screen.findByRole('link', { name: 'Dismiss' });
  expect(dismiss.getAttribute('href')).toBe('/runners?view=groups&org=Beta');
  fireEvent.click(screen.getByRole('link', { name: /Default/ }));
  expect(await screen.findByText('Membership may be incomplete.')).toBeTruthy();
  expect(screen.queryByText('No members')).toBeNull();
});

test('legacy inventory does not fabricate a default group or an empty group catalog', async () => {
  show('/runners', { runners: [{ name: 'Build', owner: 'Alpha', id: 5, status: 'idle' }] });
  expect(await screen.findByText('Not reported')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Runner groups' }));
  expect(await screen.findByText('Runner group data unavailable.')).toBeTruthy();
});

test('confirmed empty inventories and groups stay distinct from unavailable member types', async () => {
  show('/runners?runner=gone', {
    runners: [],
    hostedRunners: [],
    groups: [{ ...group, membersPartial: true, selfHostedPartial: false, hostedPartial: true }],
    coverage: {
      partial: true,
      groupsPartial: false,
      selfHostedPartial: false,
      hostedPartial: true,
      warnings: ['Some larger runners are unavailable.'],
    },
  });
  expect(await screen.findByText('No self-hosted runners found.')).toBeTruthy();
  expect(screen.getByText('Larger runner data unavailable.')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Dismiss' }).getAttribute('href')).toBe('/runners');
  fireEvent.click(screen.getByRole('link', { name: 'Runner groups' }));
  fireEvent.click(await screen.findByRole('link', { name: /Default/ }));
  expect(await screen.findByText('No members')).toBeTruthy();
  expect(screen.getByText('Membership unavailable')).toBeTruthy();
});

test('filter by a specific Default group and label, then refresh without losing the selected runner', async () => {
  const local = {
    ...group,
    scope: 'org',
    owner: 'Beta',
    organizations: ['Beta'],
    access: [group.access[1]],
    key: 'local',
  };
  show('/runners?org=Beta', {
    ...snapshot,
    groups: [group, local],
    runners: [runner, { ...runner, scope: 'org', key: 'local-vm', name: 'Local', groupKey: local.key }],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
  const option = screen.getByRole('option', { name: 'Default · Organization · Beta' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Runner group' }), {
    target: { value: option.value },
  });
  expect(screen.queryByRole('link', { name: 'Build machine' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'x64' }));
  expect(screen.getByRole('searchbox', { name: 'Filter by label' }).value).toBe('x64');
  fireEvent.click(screen.getByRole('link', { name: 'Local' }));
  expect(await screen.findByRole('link', { name: 'Local', expanded: true })).toBeTruthy();
  apiService.invalidateRunnerCache.mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByRole('button', { name: 'Refresh' });
  expect(apiService.invalidateRunnerCache).toHaveBeenCalledTimes(1);
  expect(apiService.getRunners).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('link', { name: 'Local', expanded: true })).toBeTruthy();
});
