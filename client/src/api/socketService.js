import { io } from 'socket.io-client';
import { socketUrl } from './endpoints';

// One connection per tab. Views subscribe and clean up only their own listeners.
export const socket = io(socketUrl, {
  transports: ['websocket'],
  path: '/socket.io',
});
