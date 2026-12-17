import React, { useState } from 'react';
import { Icon, StatusIcon } from '../../common/components/Watch';
import { formatMs, isFailed, statusInfo, statusKey } from '../../common/utils/runs';
import { barStyle, interval, jobKey, stepWindow, ticks } from './detailTimeline';

export function elapsed(span) {
  if (!span) return '—';
  return span.ms < 1000 ? '<1s' : formatMs(span.ms);
}

const count = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const tickLabel = (ms) => (ms > 0 && ms < 1000 ? '<1s' : formatMs(ms).replace(/m 0{1,2}s$/, 'm'));
export function Timeline({ jobs, range, liveEnd, expanded, toggle }) {
  const markers = ticks(range?.ms);
  const stepCount = jobs.reduce((sum, job) => sum + (job.steps?.length || 0), 0);
  return (
    <article className="pane timeline">
      <div className="ph">
        <h2>Job timeline</h2>
        <span className="quiet">
          {count(jobs.length, 'job')} · {count(stepCount, 'step')}
        </span>
        <div className="space" />
        <span className="totals">
          <StatusIcon value="success" size={16} />
          {jobs.filter((job) => statusKey(job) === 'success').length} passed
          <StatusIcon value="failure" size={16} />
          {jobs.filter(isFailed).length} failed
        </span>
      </div>
      {jobs.length === 0 ? (
        <p className="detail-empty">No job information available.</p>
      ) : (
        <div className="table-scroll">
          <div className="job-chart">
            <div className="scale">
              <div>Job</div>
              <div className="ticks">
                {markers.map((ms) => (
                  <span key={ms} style={{ left: `${(100 * ms) / range.ms}%` }}>
                    {tickLabel(ms)}
                  </span>
                ))}
                {!range && 'Timing unavailable'}
              </div>
              <div>Duration</div>
            </div>
            {jobs.map((job, i) => {
              const key = jobKey(job, i);
              const open = expanded.includes(key);
              const span = interval(job, liveEnd);
              const bar = barStyle(span, range);
              return (
                <div key={key} className={`job-row${isFailed(job) ? ' picked' : ''}`}>
                  <div>
                    <button
                      type="button"
                      className="detail-job-toggle"
                      aria-expanded={open}
                      aria-controls={open ? `job-${key}` : undefined}
                      onClick={() => toggle(key)}
                      title={`${open ? 'Hide' : 'Show'} steps: ${job.name}`}
                    >
                      <StatusIcon value={job} />
                      <span className="sr-only">{statusInfo(job)[0]}: </span>
                      <b className="ellip">{job.name}</b>
                      <Icon name={open ? 'chevron' : 'right'} size={14} />
                    </button>
                  </div>
                  <div className="track" aria-hidden="true">
                    {markers.slice(0, -1).map((ms) => (
                      <i key={ms} className="detail-gridline" style={{ left: `${(100 * ms) / range.ms}%` }} />
                    ))}
                    {bar && <i className={`t-bar ${statusInfo(job)[1]}`} style={bar} />}
                    {job.steps?.filter(isFailed).map((step, index) => {
                      const failure = barStyle(interval(step), range);
                      return failure && <i key={step.number ?? index} className="t-fail" style={failure} />;
                    })}
                  </div>
                  <span>{elapsed(span)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}

export function JobSteps({ job, panelId, runUrl, liveEnd, failedRef }) {
  const [earlier, setEarlier] = useState(false);
  const [later, setLater] = useState(false);
  const steps = job.steps || [];
  const { start, end, index } = stepWindow(steps, earlier, later);
  const runner = [job.runner_name, job.runner_os, job.runner_image_version].filter(Boolean).join(' · ');
  return (
    <article id={panelId} className="pane steps">
      <div className="ph">
        <h2>
          <Icon name="terminal" size={19} />
          <span className="ellip" title={job.name}>
            {job.name}
          </span>
        </h2>
        <span className="tag">{count(steps.length, 'step')}</span>
        <div className="space" />
        {runUrl && job.id && (
          <a
            className="link"
            href={`${runUrl.split(/[?#]/)[0].replace(/\/$/, '')}/job/${job.id}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            View job logs <Icon name="open" size={15} />
          </a>
        )}
      </div>
      {runner && (
        <div className="detail-runner quiet ellip" title={runner}>
          Runner: {runner}
        </div>
      )}
      {!steps.length && <p className="detail-empty">No step information available.</p>}
      {index > 2 && (
        <button className="prev" type="button" aria-expanded={earlier} onClick={() => setEarlier(!earlier)}>
          <Icon name="chevron" size={14} />
          {earlier ? 'Hide' : 'Show'} {index - 2} earlier {index === 3 ? 'step' : 'steps'}
        </button>
      )}
      {steps.slice(start, end).map((step, i) => {
        const failed = isFailed(step);
        return (
          <div
            key={step.number ?? start + i}
            className={`step${failed ? ' stepfailed' : ''}`}
            ref={start + i === index ? failedRef : undefined}
            tabIndex={failed ? -1 : undefined}
          >
            <span className="mono">{step.number ?? start + i + 1}</span>
            <StatusIcon value={step} size={18} />
            <span className="sr-only">{statusInfo(step)[0]}: </span>
            <b title={step.name}>{step.name}</b>
            <div className="space" />
            <span>{statusKey(step) === 'skipped' ? 'Skipped' : elapsed(interval(step, liveEnd))}</span>
          </div>
        );
      })}
      {index >= 0 && steps.length > index + 3 && (
        <button className="next" type="button" aria-expanded={later} onClick={() => setLater(!later)}>
          <Icon name="chevron" size={14} />
          {later ? 'Hide' : 'Show'} {steps.length - index - 3} later{' '}
          {steps.length === index + 4 ? 'step' : 'steps'}
        </button>
      )}
    </article>
  );
}
