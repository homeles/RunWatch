import { renderHook } from '@testing-library/react';
import { socket } from '../../api/socketService';
import { useRunEvents } from './useRunEvents';
jest.mock('../../api/socketService', () => ({ socket: { on: jest.fn(), off: jest.fn() } }));
test('job, run, bulk, delete and reconnect subscriptions use the current callback and clean up only their handlers', () => {
  const first = jest.fn(),
    next = jest.fn();
  const { rerender, unmount } = renderHook((cb) => useRunEvents(cb), { initialProps: first });
  const handlers = Object.fromEntries(socket.on.mock.calls);
  expect(Object.keys(handlers)).toEqual(
    expect.arrayContaining([
      'connect',
      'workflowUpdate',
      'workflowJobsUpdate',
      'workflowBulkUpdate',
      'workflowDeleted',
    ])
  );
  rerender(next);
  handlers.workflowJobsUpdate({ run: { id: 1 } });
  expect(first).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledWith('workflowJobsUpdate', { run: { id: 1 } });
  unmount();
  for (const [key, handler] of Object.entries(handlers))
    expect(socket.off).toHaveBeenCalledWith(key, handler);
});
