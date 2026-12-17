import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusIcon } from '../../common/components/Watch';
import { durationMs, formatMs, isActive, runPath, shortDate, statusInfo } from '../../common/utils/runs';
import { durationScale, failureSignal, median, runLabel } from './historyData';

const CHART_SIZE = 30;
const groupedLabels = { F: 'Failed', Q: 'Waiting', K: 'Other' };

function DurationChart({ items, now }) {
  const bars = items
    .slice(0, CHART_SIZE)
    .reverse()
    .map((item) => ({ run: item.run, ms: durationMs(item, now) }));
  const timed = bars.filter((bar) => bar.ms != null);
  const middle = median(timed.filter(({ run }) => !isActive(run)).map(({ ms }) => ms));
  const { limit, ticks } = durationScale(Math.max(0, ...timed.map(({ ms }) => ms)));
  const tones = new Map();
  for (const { run } of timed) {
    const [label, tone] = statusInfo(run);
    tones.set(tone, tones.has(tone) && tones.get(tone) !== label ? groupedLabels[tone] : label);
  }
  const stride = Math.ceil(bars.length / (bars.some(({ run }) => runLabel(run).length > 6) ? 4 : 6));
  return (
    <article className="pane durations">
      <div className="ph">
        <h2>Run duration</h2>
        {items.length > CHART_SIZE && <span className="quiet">Last {CHART_SIZE} runs</span>}
        <div className="space" />
        <div className="legend">
          {Array.from(tones, ([tone, label]) => (
            <span key={tone}>
              <i className={tone} />
              {label}
            </span>
          ))}
          {middle != null && (
            <span title="Median duration of completed runs in this chart">
              <em />
              Median {formatMs(middle)}
            </span>
          )}
        </div>
      </div>
      {timed.length ? (
        <div className="bars durbars" role="group" aria-label="Run duration, oldest to newest">
          {ticks.map(({ ms, label }) => (
            <div
              className="gridline"
              key={ms}
              aria-hidden="true"
              style={{ bottom: `${(ms / limit) * 100}%` }}
            >
              <span>{label}</span>
            </div>
          ))}
          <div className="bars-in">
            {bars.map(({ run, ms }, i) => {
              const [label, tone] = statusInfo(run);
              const title = `${runLabel(run)} · ${label} · ${formatMs(ms)}`;
              const current = i === bars.length - 1;
              const tick = current || (i % stride === 0 && bars.length - 1 - i >= stride * 0.7);
              return (
                <Link className="col" key={run.id} title={title} aria-label={title} to={runPath(run.id)}>
                  {ms != null && (
                    <div
                      className={`piece ${tone}${current ? ' current' : ''}`}
                      style={{ height: `${(ms / limit) * 100}%` }}
                    />
                  )}
                  {tick && <div className="xlab">{runLabel(run)}</div>}
                </Link>
              );
            })}
          </div>
          {middle != null && (
            <div className="mid-line" aria-hidden="true" style={{ bottom: `${(middle / limit) * 100}%` }} />
          )}
        </div>
      ) : (
        <p className="no-times">No run durations recorded.</p>
      )}
    </article>
  );
}

function FailurePanel({ items }) {
  const signal = useMemo(() => failureSignal(items), [items]);
  const recurring = signal?.count > 1;
  const { run } = signal?.item || items[0];
  const heading = signal?.name || statusInfo(run)[0];
  return (
    <article className="pane recurring">
      <div className={`signal-label ${statusInfo(run)[1]}`}>
        <StatusIcon value={run} size={19} />
        {recurring ? 'Recurring failure' : signal ? 'Latest failure' : 'Latest run'}
      </div>
      <h2 title={heading}>
        <span className="ellip">{heading}</span>
      </h2>
      <p>
        {recurring ? (
          <>
            The same step failed in{' '}
            <b>
              {signal.count} of {items.length} runs
            </b>
            .<br />
          </>
        ) : signal && !signal.name ? (
          <>
            No failed step was recorded.
            <br />
          </>
        ) : null}
        {recurring && 'Latest: '}
        <span className="mono">{runLabel(run)}</span> on {shortDate(run.created_at)}.
      </p>
      <Link className="link" to={runPath(run.id)}>
        {signal && run !== items[0].run ? 'Inspect latest failure' : 'Inspect latest run'}{' '}
        <Icon name="arrow" size={15} />
      </Link>
    </article>
  );
}

export default function HistoryChart({ items, now }) {
  return (
    <div className="splitrow hist-top">
      <DurationChart items={items} now={now} />
      <FailurePanel items={items} />
    </div>
  );
}
