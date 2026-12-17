import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../../common/components/Watch';
import { formatMs, percent, statusInfo, statusKey } from '../../common/utils/runs';
import { outcomes, runMetrics } from './repositoryData';
import './runTable.css';

// Keep a user's filters and page when they inspect a run and navigate back.
export function useTableQuery() {
  const [params, setParams] = useSearchParams();
  const update = (changes) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  return [Object.fromEntries(params), update];
}

export function StatusFilter({ runs, value, onChange, label }) {
  const keys = new Set(['success', 'failure', ...runs.map(statusKey)]);
  if (value) keys.add(value);
  return (
    <select className="ctrl" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All statuses</option>
      {Array.from(keys, (key) => (
        <option key={key} value={key}>
          {statusInfo(key)[0]}
        </option>
      ))}
    </select>
  );
}

export function FilterButton({ open, toggle, count }) {
  return (
    <button className="ctrl" aria-expanded={open} aria-controls="table-filters" onClick={toggle}>
      <Icon name="sliders" size={16} /> Filters{count > 0 && ` (${count})`}
    </button>
  );
}

export function SummaryTag({ label, items }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="summary-tag"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button className="tag K" title="Run statistics" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label} <Icon name={open ? 'up' : 'chevron'} size={13} />
      </button>
      {open && <RunSummary items={items} close={() => setOpen(false)} />}
    </div>
  );
}

function RunSummary({ items, close }) {
  const { passed, failed, decided } = outcomes(items);
  const { average, p95, trend } = runMetrics(items);
  return (
    <div className="pane run-summary">
      <div className="ph">
        <h2>All runs</h2>
        <div className="space" />
        <button className="link" onClick={close}>
          Close
        </button>
      </div>
      <p>
        {passed} passed · {failed} failed · {items.length - decided} other
      </p>
      <p>Pass rate: {percent(passed, decided)}</p>
      <p>Average duration: {formatMs(average)}</p>
      <p>95th percentile: {formatMs(p95)}</p>
      <p>Failure trend vs. previous 7 days: {trend}</p>
      <p className="quiet">Rates and durations use passed and failed runs.</p>
    </div>
  );
}
