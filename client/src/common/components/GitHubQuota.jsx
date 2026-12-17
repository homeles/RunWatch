import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import apiService from '../../api/apiService';
import { socket } from '../../api/socketService';
import { Icon } from './Icon';
import { formatCount, quotaSummary, quotaTone, resetLabel, updateQuotas } from '../utils/quotas';
import '../styles/quotas.css';

function useQuotas() {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  const refresh = useCallback(async () => {
    if (pending.current || document.hidden) return;
    pending.current = true;
    setRefreshing(true);
    try {
      const items = await apiService.getRateLimits();
      setRows((previous) => updateQuotas(previous, items, true));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setRefreshing(false);
      setNow(Date.now());
    }
  }, []);
  useEffect(() => {
    const update = (items) => {
      setRows((previous) => updateQuotas(previous, items));
      setNow(Date.now());
    };
    refresh();
    const poll = setInterval(refresh, 60000);
    const tick = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 10000);
    document.addEventListener('visibilitychange', refresh);
    socket.on('connect', refresh);
    socket.on('githubQuota', update);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      document.removeEventListener('visibilitychange', refresh);
      socket.off('connect', refresh);
      socket.off('githubQuota', update);
    };
  }, [refresh]);
  return { rows, failed, now, refreshing, refresh };
}

function QuotaLine({ row, now, selected }) {
  const { login, remaining, limit, used, resetAt, checkedAt, stale } = row;
  const unavailable = row.unavailable || resetAt <= now;
  return (
    <li className={`quota-row${selected ? ' quota-focus' : ''}`}>
      <div className="quota-name">
        <strong>{login}</strong>
        {unavailable ? (
          <span className="quota-muted">Unavailable</span>
        ) : (
          <span className={quotaTone(row)}>
            {formatCount(remaining)} / {formatCount(limit)} left
          </span>
        )}
      </div>
      {!unavailable && (
        <>
          <div className="quota-track" aria-hidden="true">
            <i className={quotaTone(row)} style={{ width: `${(100 * remaining) / limit}%` }} />
          </div>
          <div className="quota-note">
            <span>
              {formatCount(used)} used{stale ? ' · stale' : ''}
            </span>
            <time
              dateTime={new Date(resetAt).toISOString()}
              title={`Checked ${new Date(checkedAt).toLocaleTimeString()} · Resets ${new Date(resetAt).toLocaleString()}`}
            >
              Resets {resetLabel(resetAt, now)}
            </time>
          </div>
        </>
      )}
    </li>
  );
}

export default function GitHubQuota({ org }) {
  const { rows, failed, now, refresh, refreshing } = useQuotas();
  const [open, setOpen] = useState(false);
  const panel = useId(),
    button = useRef(null),
    root = useRef(null);
  const { selected, partial, multiple } = quotaSummary(rows, org, now);
  const stale = failed || selected?.stale;
  const unavailable = !selected;
  const caption =
    !rows && !failed
      ? 'Loading'
      : unavailable
        ? 'Unavailable'
        : `${formatCount(selected.remaining)} / ${formatCount(selected.limit)} left`;
  const label = `GitHub App REST API · ${selected?.login || org || 'All organizations'} · ${caption}${multiple ? ' · Lowest remaining percentage' : ''}${stale ? ' · Stale' : ''}${partial ? ' · Partial data' : ''}`;
  useEffect(() => {
    if (!open) return;
    const closeOutside = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="quota" ref={root}>
      <button
        type="button"
        className={`quota-button ${selected ? quotaTone(selected) : 'K'}`}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        ref={button}
        onClick={() => setOpen((x) => !x)}
      >
        <Icon name="spark" size={16} />
        <span className="quota-key">API{multiple && <span className="quota-wide"> · lowest</span>}</span>
        {selected ? (
          <>
            <b>{formatCount(selected.remaining)}</b>
            <span className="quota-wide quota-denominator">/ {formatCount(selected.limit)} left</span>
          </>
        ) : (
          <b>—</b>
        )}
        {(partial || stale) && <Icon name="alert" className="Q" size={14} />}
        <Icon name="chevron" className="quota-arrow" size={13} />
      </button>
      {open && (
        <section id={panel} className="quota-popover pane" aria-label="GitHub App REST API quotas">
          <div className="quota-title">
            <h2>GitHub App · REST API{process.env.REACT_APP_DEMO_MODE === 'true' && ' (demo)'}</h2>
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing}
              aria-label="Refresh API limits"
              title="Refresh API limits"
            >
              <Icon name="refresh" size={16} />
            </button>
          </div>
          <p className="quota-muted">
            {org ? `Selected: ${org}` : multiple ? 'Lowest remaining:' : 'Core requests per installation.'}{' '}
            {selected && multiple && (
              <strong>
                {selected.login} ({Number(((100 * selected.remaining) / selected.limit).toFixed(1))}%)
              </strong>
            )}
            {!selected && !!rows?.length && <span> No current reading.</span>}
          </p>
          {failed && (
            <p className="Q">
              Couldn’t refresh. {rows ? 'Showing the last known readings.' : 'No readings available.'}
            </p>
          )}
          {!failed && !rows && <p>Checking GitHub…</p>}
          {rows?.length === 0 && <p>No GitHub App installations connected.</p>}
          {rows?.length > 0 && (
            <ul>
              {rows.map((row) => (
                <QuotaLine key={row.id} row={row} now={now} selected={row.id === selected?.id} />
              ))}
            </ul>
          )}
          <div className="quota-bottom">REST core only · Separate limits per installation</div>
        </section>
      )}
    </div>
  );
}
