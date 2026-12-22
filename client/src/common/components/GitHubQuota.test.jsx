import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import apiService from '../../api/apiService';
import { socket } from '../../api/socketService';
import GitHubQuota from './GitHubQuota';
import { quotaSummary, quotaTone, resetLabel, updateQuotas } from '../utils/quotas';

vi.mock('../../api/apiService', () => ({ default: { getRateLimits: vi.fn() } }));
vi.mock('../../api/socketService', () => ({ socket: { on: vi.fn(), off: vi.fn() } }));
const now = Date.now();
const alpha = {
  id: 7,
  login: 'alpha',
  limit: 15000,
  remaining: 1500,
  used: 13500,
  resetAt: now + 3600000,
  checkedAt: now,
};
const beta = {
  id: 9,
  login: 'beta',
  limit: 5000,
  remaining: 1200,
  used: 3800,
  resetAt: now + 1800000,
  checkedAt: now,
};
const rows = [beta, alpha];
afterEach(() => vi.clearAllMocks());

test('all organizations uses the smallest percentage, not a sum or smallest absolute count', () => {
  expect(quotaSummary(rows, '', now).selected).toBe(alpha);
  expect(quotaSummary(rows, 'BETA', now).selected).toBe(beta);
  expect(quotaSummary(rows, 'not-installed', now).selected).toBeUndefined();
  expect(quotaTone(alpha)).toBe('F');
  expect(quotaTone(beta)).toBe('Q');
  expect(quotaTone({ ...beta, remaining: 1300 })).toBe('R');
});
test('separate unavailable, stale and exhausted budgets; never show an expired remaining value', () => {
  const offline = { id: 1, login: 'missing', unavailable: true };
  const exhausted = { ...alpha, remaining: 0 };
  expect(quotaSummary([exhausted, offline], '', now)).toMatchObject({ selected: exhausted, partial: true });
  expect(quotaSummary(rows, 'beta', beta.resetAt).selected).toBeUndefined();
  expect(quotaSummary([{ ...beta, stale: true }], 'beta', now).partial).toBe(true);
  expect(resetLabel(now + 90 * 60000, now)).toBe('in 1h 30m');
});
test('old poll responses cannot undo a socket update, new windows reset and removed installations disappear', () => {
  const [next] = updateQuotas([beta], [{ ...beta, remaining: 15, checkedAt: now + 1000 }]);
  expect(updateQuotas([next], [beta], true)[0].remaining).toBe(15);
  expect(
    updateQuotas([next], [{ ...beta, remaining: 4900, checkedAt: now + 2000, resetAt: now + 7200000 }])[0]
      .remaining
  ).toBe(4900);
  expect(updateQuotas(rows, [alpha], true)).toEqual([alpha]);
});
test('breakdown, scoped counter, real-time change, escape and outside close', async () => {
  apiService.getRateLimits.mockResolvedValue(rows);
  const { rerender, unmount } = render(<GitHubQuota org="" />);
  const button = await screen.findByRole('button', { name: /alpha.*1,500/ });
  fireEvent.click(button);
  expect(screen.getByText('13,500 used')).toBeTruthy();
  expect(screen.getByText('3,800 used')).toBeTruthy();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  rerender(<GitHubQuota org="beta" />);
  expect(button.getAttribute('aria-label')).toContain('1,200 / 5,000 left');
  const listener = socket.on.mock.calls.find(([k]) => k === 'githubQuota')[1];
  act(() => listener([{ ...beta, remaining: 0, used: 5000, checkedAt: now + 2000 }]));
  expect(button.getAttribute('aria-label')).toContain('0 / 5,000 left');
  fireEvent.click(button);
  fireEvent.pointerDown(document.body);
  expect(button.getAttribute('aria-expanded')).toBe('false');
  unmount();
  expect(socket.off).toHaveBeenCalledWith('githubQuota', listener);
});
