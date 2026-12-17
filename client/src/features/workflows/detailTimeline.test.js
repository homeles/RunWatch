import {
  barStyle,
  firstFailure,
  interval,
  previousRun,
  stepWindow,
  ticks,
  timelineRange,
} from './detailTimeline';

const at = (second) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();

test('uses the actual step interval and includes the initial queue without extending to a later metadata edit', () => {
  const item = {
    run: { created_at: at(0), updated_at: at(300), conclusion: 'failure' },
    jobs: [{ started_at: at(10), completed_at: at(100), conclusion: 'failure' }],
  };
  const range = timelineRange(item);
  expect(barStyle(interval(item.jobs[0]), range)).toEqual({ left: '10%', width: '90%' });
  expect(barStyle(interval({ started_at: at(35), completed_at: at(42) }), range)).toEqual({
    left: '35%',
    width: '7%',
  });
  expect(ticks(1500)).toEqual([0, 1500]);
  expect(ticks(223000)).toEqual([0, 60000, 120000, 180000, 223000]);
});

test('never invents a bar for missing, inverted or equal times; only running intervals use the live clock', () => {
  const now = Date.parse(at(20));
  const start = { started_at: at(10) };
  expect(interval({ ...start, conclusion: 'failure' }, now)).toBeNull();
  expect(interval({ ...start, status: 'queued' }, now)).toBeNull();
  expect(interval({ ...start, status: 'in_progress' }, now).ms).toBe(10000);
  expect(interval({ ...start, completed_at: at(9) })).toBeNull();
  expect(
    barStyle(interval({ ...start, completed_at: at(10) }), interval({ ...start, completed_at: at(15) }))
  ).toBeNull();
});

test('focuses the first failed step with real neighboring entries even when numbers are sparse', () => {
  const steps = Array.from({ length: 10 }, (_, i) => ({
    number: 2 * i + 1,
    conclusion: [4, 8].includes(i) ? 'failure' : 'success',
  }));
  const jobs = [
    { id: 1, conclusion: 'success', steps: [] },
    { id: 2, conclusion: 'timed_out', steps },
  ];
  expect(firstFailure(jobs)).toMatchObject({ key: '2', step: { number: 9 } });
  expect(stepWindow(steps, false, false)).toEqual({ start: 2, end: 7, index: 4 });
  expect(stepWindow(steps, true, true)).toEqual({ start: 0, end: 10, index: 4 });
  expect(firstFailure([{ id: 3, conclusion: 'startup_failure' }]).step).toBeUndefined();
});

test('previous run is the next older stored record, not id minus one', () => {
  const runs = [90, 70, 55].map((id) => ({ run: { id } }));
  expect(previousRun(runs, '70').id).toBe(55);
  expect(previousRun(runs, 55)).toBeNull();
  expect(previousRun(runs, 1)).toBeNull();
});
