import React from 'react';
import { Link } from 'react-router-dom';
import { durationMs, formatMs, isFailed, runPath, shortDate, statusInfo, statusKey } from '../utils/runs';
import { Icon } from './Icon';
export { Icon };

export function StatusIcon({ value, size = 17, mini = false }) {
  const [, tone] = statusInfo(value);
  const filled = !mini && (tone === 'S' || tone === 'F');
  return (
    <svg
      className={`icon st ${tone}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke={filled ? 'var(--bg)' : 'currentColor'}
      strokeWidth={filled ? 2.7 : 2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {filled && <circle cx="12" cy="12" r="10.7" stroke="none" fill="currentColor" />}
      {tone === 'S' && <path d="M6.8 12.2 10.4 16 17.5 8.5" />}
      {tone === 'F' && <path d="m8.2 8.2 7.6 7.6m-7.6 0 7.6-7.6" />}
      {tone === 'R' && (
        <>
          <circle cx="12" cy="12" r="8.6" strokeOpacity=".28" />
          <path d="M12 3.4a8.6 8.6 0 1 1-8.6 8.6" />
        </>
      )}
      {tone === 'Q' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 6.8V12l3.4 2.1" />
        </>
      )}
      {tone === 'K' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M6.5 17.5l11-11" />
        </>
      )}
    </svg>
  );
}

export function StatusBadge({ value, label }) {
  const [text, tone] = statusInfo(value);
  return (
    <span className={`badge ${tone}`}>
      <StatusIcon value={value} />
      {label || text}
    </span>
  );
}

export function HistoryStrip({ items = [] }) {
  const recent = items
    .filter((x) => x.run?.id)
    .sort((a, b) => Date.parse(b.run.created_at) - Date.parse(a.run.created_at) || b.run.id - a.run.id)
    .slice(0, 10)
    .reverse();
  return (
    <div className="strip regular" role="group" aria-label="Last ten runs, oldest to newest">
      {Array.from({ length: 10 - recent.length }, (_, i) => (
        <span className="cell _" key={`blank-${i}`} aria-hidden="true" />
      ))}
      {recent.map((item, i) => {
        const { run } = item;
        const [text, tone] = statusInfo(run);
        const latest = i === recent.length - 1;
        const desc = `${latest ? 'Latest · ' : ''}${item.workflow?.name || 'Run'} #${run.number ?? run.id} · ${text} · ${formatMs(durationMs(item))} · ${shortDate(run.created_at, true)} UTC`;
        return (
          <Link
            className={`cell ${tone}${latest ? ' last' : ''}`}
            key={run.id}
            to={runPath(run.id)}
            title={desc}
            aria-label={desc}
          >
            <StatusIcon value={run} size={16} mini />
          </Link>
        );
      })}
    </div>
  );
}

export function Crumbs({ items }) {
  return (
    <div className="crumbs" role="navigation" aria-label="Breadcrumb">
      {items.map(({ to, text }, i) => (
        <React.Fragment key={i}>
          {i > 0 && <Icon name="right" size={13} />}
          {to ? (
            <Link title={text} to={to}>
              {text}
            </Link>
          ) : (
            <span aria-current="page">{text}</span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}
export function PageState({ loading, error, retry, empty }) {
  if (!loading && !error && !empty) return null;
  return (
    <div className="page-state" role={error ? 'alert' : 'status'}>
      <Icon name={loading ? 'refresh' : error ? 'alert' : 'flow'} size={24} />
      <p>{loading ? 'Loading…' : error || empty}</p>
      {error && retry && (
        <button type="button" className="ctrl" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function Pager({ page, total, pageSize, onChange, unit = 'runs' }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  return (
    <div className="pager">
      <span>
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString()}{' '}
        {unit}
      </span>
      <div className="space" />
      <button disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <Icon name="left" size={15} />
        Previous
      </button>
      <label>
        Page{' '}
        <input
          key={page}
          aria-label="Page"
          type="number"
          min="1"
          max={pages}
          defaultValue={page}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const next = e.target.valueAsNumber;
            if (Number.isInteger(next) && next >= 1 && next <= pages && next !== page) onChange(next);
            else e.target.value = page;
          }}
        />{' '}
        of {pages}
      </label>
      <button disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next
        <Icon name="right" size={15} />
      </button>
    </div>
  );
}
export function Legend() {
  return (
    <div className="legend">
      <span>
        <i className="S" />
        Passed
      </span>
      <span>
        <i className="F" />
        Failed
      </span>
    </div>
  );
}
export function DailyBars({ items = [], days = 14, className = '' }) {
  const counts = new Map();
  for (const { run } of items) {
    const t = Date.parse(run?.created_at);
    if (!Number.isFinite(t)) continue;
    const date = new Date(t).toISOString().slice(0, 10);
    const row = counts.get(date) || { passed: 0, failed: 0 };
    if (statusKey(run) === 'success') row.passed++;
    if (isFailed(run)) row.failed++;
    counts.set(date, row);
  }
  const dates = Array.from({ length: days }, (_, i) =>
    new Date(Date.now() - (days - 1 - i) * 86400000).toISOString().slice(0, 10)
  );
  const rows = dates.map((date) => ({ date, passed: 0, failed: 0, ...counts.get(date) }));
  const peak = Math.max(2, ...rows.map((d) => d.passed + d.failed));
  const steps = peak < 5 ? 2 : 4;
  const max = Math.ceil(peak / steps) * steps;
  return (
    <div
      className={`bars ${className}`}
      role="group"
      aria-label={`Passed and failed runs per UTC day, last ${days} days`}
    >
      {Array.from({ length: steps + 1 }, (_, i) => (
        <div className="gridline" aria-hidden="true" key={i} style={{ bottom: `${(100 * i) / steps}%` }}>
          <span>{(i * max) / steps}</span>
        </div>
      ))}
      <div className="bars-in">
        {rows.map(({ date, passed, failed }, i) => {
          const label = `${date} UTC: ${passed} passed, ${failed} failed`;
          return (
            <div className="col" key={date} title={label} role="img" aria-label={label}>
              {passed > 0 && <div className="piece S" style={{ height: `${(100 * passed) / max}%` }} />}
              {failed > 0 && <div className="piece F" style={{ height: `${(100 * failed) / max}%` }} />}
              {(i === days - 1 || (i % Math.ceil(days / 5) === 0 && i < days - 2)) && (
                <div className="xlab">{shortDate(date)}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
