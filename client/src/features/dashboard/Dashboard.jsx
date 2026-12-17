import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import apiService from '../../api/apiService';
import { useOrg } from '../../common/context/OrgContext';
import { useRunEvents } from '../../common/hooks/useRunEvents';
import { HistoryStrip, Icon, PageState, Pager, StatusBadge, StatusIcon } from '../../common/components/Watch';
import {
  durationMs,
  formatMs,
  githubRepoUrl,
  historyPath,
  relativeTime,
  repoPath,
  runPath,
  statusKey,
  statuses,
} from '../../common/utils/runs';
import { jobTotals, loadBoard, readPreference, savePreference } from './board';
import './dashboard.css';

const primaryStatuses = ['failure', 'in_progress', 'queued', 'success', 'skipped'];
const pageSizes = [6, 12, 30, 50, 100];
const maxPins = 30; // Bound the size of the pinned filter sent in the URL.
const pinKey = 'runwatch.pinnedRepos';
const validStatus = (key) =>
  Object.hasOwn(statuses, key) && !['online', 'offline', 'idle', 'busy'].includes(key);

function Timing({ item, now, threshold }) {
  const { run, jobs = [] } = item;
  const key = statusKey(run);
  const elapsed = durationMs(item, now);
  const time = formatMs(elapsed);
  const total = item.jobCount ?? jobs.length;
  const done = item.completedJobs ?? jobs.filter((j) => j.status === 'completed').length;
  if (key === 'in_progress')
    return (
      <span className="time">
        {total > 0 && (
          <>
            <span className="R">
              {done} of {total} jobs
            </span>
            <i />
          </>
        )}
        {time}
      </span>
    );
  if (['queued', 'pending', 'waiting', 'requested'].includes(key)) {
    const slow = key === 'queued' && elapsed >= threshold * 60000;
    return (
      <span className={`time ${slow ? 'Q' : ''}`}>
        <Icon name={slow ? 'alert' : 'queue'} size={15} />
        {key === 'queued' ? 'Queued' : 'Waiting'} {time}
      </span>
    );
  }
  return (
    <span className="time">
      {key !== 'skipped' && elapsed !== null && (
        <>
          <Icon name="time" size={15} />
          {time}
          <i />
        </>
      )}
      <time title={new Date(run.created_at).toLocaleString()}>{relativeTime(run.created_at, now)}</time>
    </span>
  );
}

function RepoCard({ repo, showOrg, pinned, onPin, now, threshold }) {
  const [expanded, setExpanded] = useState(false);
  const { fullName, workflows } = repo;
  const preview = 3;
  return (
    <article className="card repo-card" aria-label={fullName}>
      <div className="repo-title">
        <Icon name="repo" size={20} />
        <h3 className="ellip">
          <Link to={repoPath(fullName)} title={fullName}>
            {showOrg ? fullName : fullName.split('/')[1]}
          </Link>
        </h3>
        <div className="space" />
        <button
          type="button"
          aria-label={`${pinned ? 'Unpin' : 'Pin'} ${fullName}`}
          title={pinned ? 'Unpin repository' : 'Pin repository'}
          aria-pressed={pinned}
          onClick={() => onPin(fullName)}
        >
          <Icon name="pin" size={16} />
        </button>
        <a
          href={githubRepoUrl(fullName)}
          target="_blank"
          rel="noreferrer"
          title="Open repository on GitHub"
          aria-label={`Open ${fullName} on GitHub`}
        >
          <Icon name="open" size={16} />
        </a>
      </div>
      <div className="rows">
        {(expanded ? workflows : workflows.slice(0, preview)).map(({ name, runs }) => {
          const latest = runs[0];
          if (!latest?.run) return null;
          const { run } = latest;
          return (
            <div key={name} className="boardrow">
              <div className="rowtop">
                <Link className="wf-name ellip" to={historyPath(fullName, name)} title={name}>
                  {name}
                </Link>
                <Link className="num" to={runPath(run.id)}>
                  #{run.number ?? run.id}
                </Link>
                <div className="space" />
                <Link to={runPath(run.id)} aria-label={`Inspect ${name} run ${run.number ?? run.id}`}>
                  <StatusBadge value={run} />
                </Link>
              </div>
              <div className="rowbottom">
                <HistoryStrip items={runs} />
                <div className="space" />
                <Timing item={latest} now={now} threshold={threshold} />
              </div>
            </div>
          );
        })}
      </div>
      {workflows.length > preview && (
        <button
          type="button"
          className="show-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((x) => !x)}
        >
          {expanded
            ? 'Show fewer'
            : `Show ${workflows.length - preview} more workflow${workflows.length - preview === 1 ? '' : 's'}`}
          <Icon name={expanded ? 'up' : 'down'} size={14} />
        </button>
      )}
    </article>
  );
}

// Refetch the server's compact page after a burst rather than patching potentially
// stale counts, sorting and membership independently in each WebSocket handler.
function useBoardData({ page, pageSize, org, search, status, sort, pinned }) {
  const [data, setData] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [revision, refresh] = React.useReducer((v) => v + 1, 0);
  const { setOrganizations } = useOrg();
  const queued = useRef(null);
  useRunEvents(() => {
    if (!queued.current)
      queued.current = setTimeout(() => {
        queued.current = null;
        refresh();
      }, 1200);
  });
  useEffect(() => {
    const polling = setInterval(() => {
      if (!document.hidden) refresh();
    }, 60000);
    const visible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(polling);
      clearTimeout(queued.current);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  const criteria = JSON.stringify([page, pageSize, org, search, status, sort, pinned]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        loadBoard({ page, pageSize, org, search, status, sort, pinned }, signal)
          .then((result) => {
            if (signal.aborted) return;
            setData({ ...result, criteria });
            setOrganizations(result.organizations || []);
            setError('');
          })
          .catch(() => {
            if (!signal.aborted) setError('Could not load the repository board.');
          });
      },
      search ? 250 : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [page, pageSize, org, search, status, sort, pinned, revision, criteria, setOrganizations]);
  useEffect(() => {
    let active = true;
    apiService
      .getJobMetrics()
      .then((result) => {
        if (active) setMetrics(result);
      })
      .catch(() => {
        if (active) setMetrics(null);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  return {
    data: data?.criteria === criteria ? data : null,
    metrics: jobTotals(metrics, org),
    error,
    refresh,
  };
}

export default function Dashboard() {
  const { org } = useOrg();
  const [params, setParams] = useSearchParams();
  const search = (params.get('q') || '').slice(0, 100);
  const page = Math.max(1, Math.min(1000000, parseInt(params.get('page'), 10) || 1));
  const sort = params.get('sort') === 'name' ? 'name' : 'recent';
  const status = validStatus(params.get('status')) ? params.get('status') : 'all';
  const [pageSize, setSize] = useState(() => {
    const n = Number(readPreference('dashboardPageSize', 12));
    return pageSizes.includes(n) ? n : 12;
  });
  const [pins, setPins] = useState(() => {
    const names = readPreference(pinKey, []);
    return Array.isArray(names) ? names.filter((x) => typeof x === 'string') : [];
  });
  const [threshold, setThreshold] = useState(() =>
    Math.max(1, Number(readPreference('alertConfig', {})?.queuedTimeAlertThreshold) || 5)
  );
  const [filters, toggleFilters] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now);
  const input = useRef(null);
  const pinnedOnly = params.get('view') === 'pins';
  const { data, metrics, error, refresh } = useBoardData({
    page,
    pageSize,
    org,
    search,
    status,
    sort,
    pinned: pinnedOnly ? pins.join(',') : undefined,
  });
  const emptyPins = pinnedOnly && !pins.length;
  const counts = emptyPins ? {} : data?.counts || {};
  const results = emptyPins ? [] : data?.repositories || [];
  const totalPages = data?.pagination?.totalPages;
  const change = useCallback(
    (values, replace = false) => {
      const next = new URLSearchParams(params);
      next.delete('page');
      for (const [name, value] of Object.entries(values)) {
        if (value) next.set(name, value);
        else next.delete(name);
      }
      setParams(next, { replace });
    },
    [params, setParams]
  );
  useEffect(() => {
    if (totalPages !== undefined && page > Math.max(1, totalPages))
      change({ page: totalPages > 1 ? totalPages : null }, true);
  }, [page, totalPages, change]);
  useEffect(() => {
    const clock = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 10000);
    function keydown(e) {
      if (e.key === 'Escape') toggleFilters(false);
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.target.closest('input,select,textarea,[contenteditable]')
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      clearInterval(clock);
      document.removeEventListener('keydown', keydown);
    };
  }, []);
  function pin(name) {
    if (!pins.includes(name) && pins.length >= maxPins) {
      setMessage(`Unpin a repository before adding another (limit ${maxPins}).`);
      return;
    }
    const next = pins.includes(name) ? pins.filter((x) => x !== name) : [...pins, name];
    setPins(next);
    savePreference(pinKey, next);
  }
  async function sync() {
    if (!window.confirm('Refresh stale queued and running workflows across all organizations from GitHub?'))
      return;
    setSyncing(true);
    setMessage('');
    try {
      const result = await apiService.syncStaleWorkflowRuns();
      setMessage(`Stale runs: ${result.synced} synced, ${result.failed} failed.`);
      refresh();
    } catch {
      setMessage('Could not sync stale runs. Check the GitHub App connection.');
    } finally {
      setSyncing(false);
    }
  }
  const selectStatus = (next) => change({ status: next === status || next === 'all' ? null : next });
  const extra = Object.keys(counts).filter(
    (key) => validStatus(key) && !primaryStatuses.includes(key) && counts[key] > 0
  );
  return (
    <div className="A board-page">
      <div className="titlebar">
        <div className="heading">
          <h1>Repository board</h1>
          <button
            type="button"
            className="scope"
            aria-pressed={pinnedOnly}
            onClick={() => change({ view: pinnedOnly ? null : 'pins' })}
            title={pinnedOnly ? 'Show all repositories' : 'Show pinned repositories'}
          >
            <Icon name="pin" size={16} />
            {pinnedOnly ? 'Pinned only' : 'Pinned'} ({pins.length})
          </button>
        </div>
        <div className="tools">
          <label className="search">
            <Icon name="search" size={18} />
            <input
              ref={input}
              type="search"
              maxLength={100}
              aria-label="Search repositories or workflows"
              placeholder="Find a repo or workflow"
              value={search}
              onChange={(e) => change({ q: e.target.value }, true)}
            />
            <kbd>/</kbd>
          </label>
          <button
            type="button"
            className="ctrl"
            aria-expanded={filters}
            aria-controls="board-filters"
            onClick={() => toggleFilters((v) => !v)}
          >
            <Icon name="sliders" />
            Filters
          </button>
          <button className="ctrl square" title="Refresh board" aria-label="Refresh board" onClick={refresh}>
            <Icon name="refresh" />
          </button>
        </div>
      </div>
      {filters && (
        <div className="board-filters" id="board-filters">
          <label>
            Status
            <select
              aria-label="Board status"
              className="ctrl"
              value={status}
              onChange={(e) => change({ status: e.target.value === 'all' ? null : e.target.value })}
            >
              <option value="all">All statuses</option>
              {Object.keys(statuses)
                .filter(validStatus)
                .map((k) => (
                  <option key={k} value={k}>
                    {statuses[k][0]}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Repository order
            <select
              className="ctrl"
              aria-label="Repository order"
              value={sort}
              onChange={(e) => change({ sort: e.target.value === 'name' ? 'name' : null })}
            >
              <option value="recent">Newest run first</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
          <label>
            Repositories per page
            <select
              aria-label="Repositories per page"
              className="ctrl"
              value={pageSize}
              onChange={(e) => {
                const size = Number(e.target.value);
                setSize(size);
                savePreference('dashboardPageSize', size);
                change({});
              }}
            >
              {pageSizes.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Queue warning
            <select
              aria-label="Queue warning"
              className="ctrl"
              value={threshold}
              onChange={(e) => {
                const n = Number(e.target.value);
                setThreshold(n);
                savePreference('alertConfig', { queuedTimeAlertThreshold: n });
              }}
            >
              {[...new Set([1, 5, 10, 15, 30, 60, threshold])].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
          <div className="space" />
          {apiService.syncStaleWorkflowRuns && (
            <button className="ctrl" onClick={sync} disabled={syncing}>
              <Icon name="refresh" />
              {syncing ? 'Syncing…' : 'Sync stale runs'}
            </button>
          )}
          <button className="link" onClick={() => change({ status: null, q: null, view: null })}>
            Clear filters
          </button>
        </div>
      )}
      <div className="summary" role="group" aria-label="Latest workflow status">
        <button className="all" aria-pressed={status === 'all'} onClick={() => selectStatus('all')}>
          <b>All workflows</b>
          <span>{data ? counts.all || 0 : '…'}</span>
        </button>
        {primaryStatuses.map((key) => (
          <button
            key={key}
            className="filter"
            aria-pressed={status === key}
            onClick={() => selectStatus(key)}
          >
            <StatusIcon value={key} size={18} />
            <span>{statuses[key][0]}</span>
            <strong>{data ? counts[key] || 0 : '…'}</strong>
          </button>
        ))}
        {(extra.length > 0 || (!primaryStatuses.includes(status) && status !== 'all')) && (
          <button
            className="filter"
            aria-pressed={!primaryStatuses.includes(status) && status !== 'all'}
            onClick={() => toggleFilters(true)}
          >
            {!primaryStatuses.includes(status) && status !== 'all' ? statuses[status][0] : 'Other'}{' '}
            <strong>
              {!primaryStatuses.includes(status) && status !== 'all'
                ? counts[status] || 0
                : extra.reduce((s, k) => s + counts[k], 0)}
            </strong>
            <Icon name="chevron" size={14} />
          </button>
        )}
        <div className="space" />
        <div className="order">
          <Icon name="history" size={16} />
          Last 10 runs
          <i />
          Oldest
          <Icon name="arrow" />
          Newest
        </div>
      </div>
      {message && (
        <div className="notice" role="status">
          {message}
          <button onClick={() => setMessage('')} aria-label="Dismiss">
            <Icon name="close" />
          </button>
        </div>
      )}
      {error && data && (
        <div className="error-note" role="alert">
          {error} Showing the last successful refresh.
        </div>
      )}
      {!results.length ? (
        <>
          <PageState
            loading={!data && !error}
            error={error}
            retry={refresh}
            empty={
              emptyPins
                ? 'Pin repositories from the board to build a personal view.'
                : 'No workflows match this view.'
            }
          />
          {(pinnedOnly || search || status !== 'all') && (
            <button className="link reset-view" onClick={() => change({ q: null, status: null, view: null })}>
              Show all workflows
            </button>
          )}
        </>
      ) : (
        <>
          <section className="board">
            {results.map((repo) => (
              <RepoCard
                key={repo.fullName}
                repo={repo}
                showOrg={!org}
                pinned={pins.includes(repo.fullName)}
                onPin={pin}
                now={now}
                threshold={threshold}
              />
            ))}
          </section>
          <Pager
            page={page}
            total={data.pagination.total}
            pageSize={pageSize}
            onChange={(next) => {
              change({ page: next });
              window.scrollTo(0, 0);
            }}
            unit="repositories"
          />
          <footer>
            <span>
              <Icon name="flow" size={16} />
              Latest run per workflow · {data.pagination.total} {pinnedOnly ? 'pinned ' : ''}
              {data.pagination.total === 1 ? 'repository' : 'repositories'}
            </span>
            <div className="space" />
            {metrics && (
              <span title="Jobs for the selected organization, independent of board filters">
                <Icon name="terminal" size={16} />
                {org || 'All organizations'} · {metrics.running} running jobs
                <i />
                {metrics.queued} queued jobs
              </span>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
