// Runtime overrides take precedence over the Compose build arguments. The Vite
// development proxy and nginx both serve /api and /socket.io on the page origin.
const runtime = window.__RUNWATCH_CONFIG__ || {};
export const apiUrl = runtime.apiUrl || import.meta.env.REACT_APP_API_URL || '/api';
export const socketUrl = runtime.socketUrl || import.meta.env.REACT_APP_WEBSOCKET_URL || window.location.origin;
