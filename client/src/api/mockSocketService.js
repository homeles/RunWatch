// The Pages demo is a local snapshot. Never open a WebSocket from a visitor's browser.
export const socket = { connected: true, on() {}, off() {} };
