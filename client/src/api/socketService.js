import { io } from 'socket.io-client';

// One connection per tab. Views subscribe and clean up only their own listeners.
export const socket = io(process.env.REACT_APP_WEBSOCKET_URL || window.location.origin, {
  transports: ['websocket'],
  path: '/socket.io',
});
