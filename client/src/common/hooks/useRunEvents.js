import { useEffect, useRef } from 'react';
import { socket } from '../../api/socketService';

const events = ['workflowUpdate', 'workflowJobsUpdate', 'workflowBulkUpdate', 'workflowDeleted', 'connect'];

/** Listen only while mounted. Never remove another page's or the header's handlers. */
export function useRunEvents(callback) {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  }, [callback]);
  useEffect(() => {
    const listeners = events.map((name) => {
      const listener = (payload) => ref.current(name, payload);
      socket.on(name, listener);
      return () => socket.off(name, listener);
    });
    return () => listeners.forEach((remove) => remove());
  }, []);
}
