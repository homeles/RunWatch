import { act, renderHook, waitFor } from '@testing-library/react';
import apiService from '../../api/apiService';
import { socket } from '../../api/socketService';
import useSettingsData from './useSettingsData';

vi.mock('../../api/socketService', () => ({ socket: { on: vi.fn(), off: vi.fn() } }));
vi.mock('../../api/apiService', () => ({
  default: {
    getActiveSync: vi.fn(async () => ({ data: null })),
    getOrganizations: vi.fn(async () => ({ data: [] })),
    getSyncHistory: vi.fn(async () => ({ data: [] })),
    getDatabaseStatus: vi.fn(async () => ({ ok: 1 })),
  },
}));

test('the first handshake does not duplicate rate-limited reads, but a reconnect refreshes them', async () => {
  const { result, unmount } = renderHook(() => useSettingsData());
  const events = Object.fromEntries(socket.on.mock.calls);
  await waitFor(() => expect(result.current.history.loading).toBe(false));
  act(() => events.connect());
  expect(apiService.getSyncHistory).toHaveBeenCalledTimes(1);
  expect(apiService.getActiveSync).toHaveBeenCalledTimes(1);
  act(() => {
    events.disconnect();
    events.connect();
  });
  await waitFor(() => expect(result.current.active.loading).toBe(false));
  expect(apiService.getSyncHistory).toHaveBeenCalledTimes(2);
  expect(apiService.getActiveSync).toHaveBeenCalledTimes(2);
  unmount();
  expect(socket.off).toHaveBeenCalledWith('disconnect', events.disconnect);
});
