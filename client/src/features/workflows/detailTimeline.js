import { durationMs, isFailed, statusKey } from '../../common/utils/runs';

export const jobKey = (job, index) => String(job.id ?? job._id ?? `job-${index}`);

// Never substitute a job's start/end for the timestamps of one of its steps.
export function interval(item, liveEnd) {
  const start = Date.parse(item?.started_at);
  const end =
    !item?.completed_at && statusKey(item) === 'in_progress' ? liveEnd : Date.parse(item?.completed_at);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return { start, end, ms: end - start };
}

export function timelineRange(item, now) {
  const start = Date.parse(item.run.created_at);
  const ms = durationMs(item, now);
  if (!Number.isFinite(start) || !(ms > 0)) return null;
  return { start, end: start + ms, ms };
}

export function barStyle(span, range) {
  if (!span || !range) return null;
  const start = Math.max(span.start, range.start);
  const end = Math.min(span.end, range.end);
  if (end <= start) return null;
  return {
    left: `${(100 * (start - range.start)) / range.ms}%`,
    width: `${(100 * (end - start)) / range.ms}%`,
  };
}

export function ticks(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return [];
  if (ms < 2000) return [0, ms];
  // About four intervals, leaving space for the right-aligned final label.
  const seconds = ms / 1000;
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400].find(
      (n) => n >= seconds / 5
    ) || Math.ceil(seconds / 345600) * 86400;
  const values = [0];
  for (let t = step; t < seconds * 0.82; t += step) values.push(t * 1000);
  return [...values, ms];
}

export function firstFailure(jobs) {
  // A job may tolerate a failed step. Prefer a failure that actually failed its job.
  const entries = jobs.map((job, index) => ({
    job,
    key: jobKey(job, index),
    step: job.steps?.find(isFailed),
  }));
  const failed = entries.filter((entry) => isFailed(entry.job));
  return failed.find((entry) => entry.step) || failed[0] || entries.find((entry) => entry.step);
}

export function stepWindow(steps, earlier, later) {
  const index = steps.findIndex(isFailed);
  const start = index < 0 || earlier ? 0 : Math.max(0, index - 2);
  const end = index < 0 || later ? steps.length : Math.min(steps.length, index + 3);
  return { start, end, index };
}

export function previousRun(items, id) {
  // The repository endpoint is newest first. Numbers need not be contiguous.
  const index = items.findIndex((item) => String(item.run?.id) === String(id));
  return index < 0 ? null : (items.slice(index + 1).find((item) => item.run?.id)?.run ?? null);
}
