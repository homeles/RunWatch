import { act, renderHook, waitFor } from '@testing-library/react';
import apiService from '../../api/apiService';
import { socket } from '../../api/socketService';
import useRepositoryRuns from './useRepositoryRuns';

jest.mock('../../api/apiService', () => ({ getRepoWorkflowRuns: jest.fn() }));
jest.mock('../../api/socketService', () => ({ socket: { on: jest.fn(), off: jest.fn() } }));

const item = { repository: { fullName: 'org/app' }, workflow: { name: 'CI / QA' }, run: { id: 2 } };

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

test('a stale response cannot replace a newer refresh', async () => {
  let resolveFirst;
  apiService.getRepoWorkflowRuns
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      })
    )
    .mockResolvedValueOnce({ data: [item] });
  const { result } = renderHook(() => useRepositoryRuns('org/app', 'CI / QA'));
  expect(apiService.getRepoWorkflowRuns).toHaveBeenCalledWith('org/app', 'CI / QA');
  await act(async () => {
    await result.current.refresh();
  });
  await act(async () => {
    resolveFirst({ data: [] });
  });
  expect(result.current.items).toEqual([item]);
  expect(result.current.loading).toBe(false);
});

test('scoped socket updates coalesce after sync, and deleted runs disappear immediately', async () => {
  jest.useFakeTimers();
  apiService.getRepoWorkflowRuns.mockResolvedValue({ data: [item] });
  const { result } = renderHook(() => useRepositoryRuns('org/app', 'CI / QA'));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const events = Object.fromEntries(socket.on.mock.calls);
  events.workflowUpdate({ ...item, workflow: { name: 'Other' } });
  events.workflowJobsUpdate({ ...item, repository: { fullName: 'org/other' } });
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(apiService.getRepoWorkflowRuns).toHaveBeenCalledTimes(1);
  events.workflowUpdate(item);
  events.workflowJobsUpdate(item);
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(apiService.getRepoWorkflowRuns).toHaveBeenCalledTimes(2);
  act(() => {
    events.workflowDeleted({ runId: item.run.id });
  });
  expect(result.current.items).toEqual([]);
});
