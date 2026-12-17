import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import apiService from '../../api/apiService';
import { Crumbs, Icon, Pager, PageState, StatusBadge } from '../../common/components/Watch';
import {
  durationMs,
  formatMs,
  githubRunUrl,
  isActive,
  isFailed,
  repoPath,
  runPath,
  shortDate,
} from '../../common/utils/runs';
import { FilterButton, StatusFilter, SummaryTag, useTableQuery } from '../repository/RunFilters';
import { pageOf } from '../repository/repositoryData';
import useRepositoryRuns from '../repository/useRepositoryRuns';
import HistoryChart from './historyChart';
import { eventName, filterRuns, runLabel, workflowUrl } from './historyData';
import './history.css';

const PAGE_SIZE = 5;

function RunRow({ item, peak, now, latest, pending, onAction }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { run, jobs = [] } = item;
  const target = runPath(run.id);
  const ms = durationMs(item, now);
  const label = runLabel(run);
  const busy = pending?.id === run.id ? pending.action : '';
  return (
    <>
      <tr
        className={`tr tds${latest ? ' is-latest' : ''}`}
        onClick={(event) => {
          if (!event.target.closest('a,button')) navigate(target);
        }}
      >
        <td className="tc">
          <Link className="mono ellip" to={target} title={label}>
            {label}
          </Link>
        </td>
        <td className="tc">
          <StatusBadge value={run} />
        </td>
        <td className="tc">
          <Icon name="branch" size={15} />
          <span className="ellip" title={run.head_branch}>
            {run.head_branch || '—'}
          </span>
        </td>
        <td className="tc">
          <Icon name={run.event === 'schedule' ? 'clock' : 'bolt'} size={15} />
          <span className="ellip" title={run.event}>
            {eventName(run.event)}
          </span>
        </td>
        <td className="tc">{jobs.length ? `${jobs.filter(isFailed).length} of ${jobs.length}` : '—'}</td>
        <td className="tc">
          <div className="elapsed-time">{formatMs(ms)}</div>
          {ms != null && (
            <span className="durationmeter" aria-hidden="true">
              <i style={{ width: `${peak ? (100 * ms) / peak : 0}%` }} />
            </span>
          )}
        </td>
        <td className="tc" title={run.created_at}>
          {shortDate(run.created_at, true)}
        </td>
        <td className="tc">
          <button
            className="run-toggle"
            aria-label={`Actions for run ${label}`}
            aria-expanded={open}
            title={`Actions for run ${label}`}
            onClick={() => setOpen(!open)}
          >
            <Icon name={open ? 'down' : 'right'} />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="run-actions">
          <td colSpan={8}>
            {run.labels?.length > 0 && (
              <span className="quiet ellip" title={run.labels.join(', ')}>
                Labels: {run.labels.join(', ')}
              </span>
            )}
            <div className="space" />
            <Link className="link" to={target}>
              Inspect run <Icon name="arrow" size={15} />
            </Link>
            <a className="ctrl" href={githubRunUrl(item)} target="_blank" rel="noreferrer">
              <Icon name="open" size={15} />
              View on GitHub
            </a>
            <button className="ctrl" disabled={!!pending} onClick={() => onAction('sync', run)}>
              <Icon name="refresh" size={15} />
              {busy === 'sync' ? 'Syncing…' : 'Sync run'}
            </button>
            <button className="ctrl delete-run" disabled={!!pending} onClick={() => onAction('delete', run)}>
              <Icon name="trash" size={15} />
              {busy === 'delete' ? 'Deleting…' : 'Delete run'}
            </button>
          </td>
        </tr>
      )}
    </>
  );
}

function RunTable({ items, requested, update, now, pending, onAction }) {
  const { page, visible } = pageOf(items, requested, PAGE_SIZE);
  const peak = items.reduce((max, item) => Math.max(max, durationMs(item, now) ?? 0), 0);
  return (
    <>
      <div className="table-scroll">
        <table className="tbl hist-list" aria-label="Run history">
          <thead>
            <tr className="tr ths">
              {['Run', 'Status', 'Branch', 'Trigger', 'Failed jobs', 'Duration', 'Started · UTC'].map(
                (text) => (
                  <th className="tc" scope="col" key={text}>
                    {text}
                  </th>
                )
              )}
              <th className="tc" scope="col" aria-label="Run actions" />
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <RunRow
                key={item.run.id}
                item={item}
                peak={peak}
                now={now}
                latest={items[0] === item}
                pending={pending}
                onAction={onAction}
              />
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={PAGE_SIZE} total={items.length} onChange={(page) => update({ page })} />
    </>
  );
}

function HistoryResults({ items, pending, onAction }) {
  const [{ branch = '', status = '', event = '', query = '', page }, update] = useTableQuery();
  const [open, setOpen] = useState(Boolean(event || query));
  const filtered = useMemo(
    () => filterRuns(items, { branch, status, event, query }),
    [items, branch, status, event, query]
  );
  const runs = items.map((item) => item.run);
  const branches = [...new Set([branch, ...runs.map((run) => run.head_branch)].filter(Boolean))].sort();
  const events = [...new Set([event, ...runs.map((run) => run.event)].filter(Boolean))].sort();
  const [now, setNow] = useState(Date.now);
  const active = filtered.some((item) => isActive(item.run));
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [active]);

  return (
    <>
      {filtered.length > 0 && <HistoryChart items={filtered} now={now} />}
      <article className="pane hist-table">
        <div className="ph">
          <h2>Run history</h2>
          <div className="space" />
          <label className="icon-select">
            <Icon name="branch" size={16} />
            <select
              className="ctrl"
              aria-label="Branch"
              title={branch || 'All branches'}
              value={branch}
              onChange={(e) => update({ branch: e.target.value })}
            >
              <option value="">All branches</option>
              {branches.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <StatusFilter
            runs={runs}
            value={status}
            onChange={(status) => update({ status })}
            label="Run status"
          />
          <FilterButton
            open={open}
            toggle={() => setOpen(!open)}
            count={[event, query].filter(Boolean).length}
          />
        </div>
        {open && (
          <div className="run-filters" id="table-filters">
            <input
              type="search"
              className="ctrl"
              placeholder="Run number, label or failed step"
              aria-label="Run number, label or failed step"
              value={query}
              onChange={(e) => update({ query: e.target.value })}
            />
            <select
              className="ctrl"
              aria-label="Trigger"
              value={event}
              onChange={(e) => update({ event: e.target.value })}
            >
              <option value="">All triggers</option>
              {events.map((value) => (
                <option value={value} key={value}>
                  {eventName(value)}
                </option>
              ))}
            </select>
            <button className="link" onClick={() => update({ branch: '', status: '', event: '', query: '' })}>
              Clear filters
            </button>
          </div>
        )}
        {filtered.length ? (
          <RunTable
            items={filtered}
            requested={page}
            update={update}
            now={now}
            pending={pending}
            onAction={onAction}
          />
        ) : (
          <PageState empty="No runs match these filters." />
        )}
      </article>
    </>
  );
}

function History({ repoName, workflowName }) {
  const { items, metadata, loading, error, refresh, remove } = useRepositoryRuns(repoName, workflowName);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);
  const path = metadata?.workflow?.path || items.find((item) => item.workflow?.path)?.workflow.path;
  const repo = repoName.split('/').pop();

  async function act(action, run) {
    const label = runLabel(run);
    if (
      action === 'delete' &&
      !window.confirm(`Delete run ${label} from RunWatch? This will not delete the run on GitHub.`)
    )
      return;
    setPending({ action, id: run.id });
    setNotice(null);
    try {
      if (action === 'delete') {
        await apiService.deleteWorkflowRun(run.id);
        remove(run.id);
      } else {
        await apiService.syncWorkflowRun(run.id);
      }
      await refresh();
      setNotice({ message: `Run ${label} ${action === 'delete' ? 'deleted' : 'synced'}.` });
    } catch {
      setNotice({ error: true, message: `Could not ${action} run ${label}. Please try again.` });
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="app history">
      <Crumbs
        items={[{ text: 'Workflows', to: '/' }, { text: repo, to: repoPath(repoName) }, { text: 'History' }]}
      />
      <div className="titlebar">
        <div className="heading">
          <h1 className="ellip" title={workflowName}>
            {workflowName}
          </h1>
          {items.length > 0 && (
            <SummaryTag label={`${items.length} ${items.length === 1 ? 'run' : 'runs'}`} items={items} />
          )}
        </div>
        <div className="tools">
          <button className="ctrl" disabled={loading || !!pending} onClick={refresh}>
            <Icon name="refresh" size={16} />
            {loading && items.length ? 'Refreshing…' : 'Refresh'}
          </button>
          <a
            className="ctrl accent"
            href={workflowUrl(repoName, workflowName, path)}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="open" size={16} />
            View workflow
          </a>
        </div>
      </div>
      {notice && (
        <div className={notice.error ? 'error-note' : 'notice'} role={notice.error ? 'alert' : 'status'}>
          {notice.message}
        </div>
      )}
      <PageState
        loading={loading && !items.length}
        error={error}
        retry={refresh}
        empty={items.length ? '' : 'No runs stored for this workflow.'}
      />
      {items.length > 0 && <HistoryResults items={items} pending={pending} onAction={act} />}
    </div>
  );
}

export default function WorkflowHistory() {
  const { repoName, workflowName } = useParams();
  return (
    <History key={JSON.stringify([repoName, workflowName])} repoName={repoName} workflowName={workflowName} />
  );
}
