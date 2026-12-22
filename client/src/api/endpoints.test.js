import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => {
  delete window.__RUNWATCH_CONFIG__;
  vi.resetModules();
});

test('without a runtime override, endpoints use build settings or the page origin', async () => {
  const { apiUrl, socketUrl } = await import('./endpoints');
  expect(apiUrl).toBe(import.meta.env.REACT_APP_API_URL || '/api');
  expect(socketUrl).toBe(import.meta.env.REACT_APP_WEBSOCKET_URL || window.location.origin);
});

test('the nginx runtime URLs override both build settings', async () => {
  const settings = { apiUrl: 'https://example.org/api', socketUrl: 'wss://example.org' };
  window.__RUNWATCH_CONFIG__ = settings;
  const { apiUrl, socketUrl } = await import('./endpoints');
  expect({ apiUrl, socketUrl }).toEqual(settings);
});

test('a partial runtime override keeps the other default', async () => {
  window.__RUNWATCH_CONFIG__ = { apiUrl: '/watch/api', socketUrl: '' };
  const { apiUrl, socketUrl } = await import('./endpoints');
  expect(apiUrl).toBe('/watch/api');
  expect(socketUrl).toBe(import.meta.env.REACT_APP_WEBSOCKET_URL || window.location.origin);
});
