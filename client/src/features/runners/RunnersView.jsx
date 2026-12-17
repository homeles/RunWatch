import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import apiService from '../../api/apiService';
import { Icon, PageState, StatusBadge, StatusIcon } from '../../common/components/Watch';
import { useOrg } from '../../common/context/OrgContext';
import { githubRepoUrl, githubRunUrl, repoPath, runPath } from '../../common/utils/runs';
import { countRunners, filterRunners, runnerGroup } from './runnerFilters';
import './runners.css';

const statuses = [
  { key: 'idle', name: 'Idle', description: 'Available for work', color: 'S' },
  { key: 'busy', name: 'Busy', description: 'Currently running jobs', color: 'R' },
  { key: 'offline', name: 'Offline', description: 'Not accepting jobs', color: 'F' },
];
const columns = ['Status', 'Runner', 'Organization', 'Group', 'Labels', 'Current job', ''];
const pollInterval = 30000;

function useRunnerFleet() {
  const [access, setAccess] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let current = true;
    setAccess(null);
    apiService
      .getRunnersStatus()
      .then((status) => {
        if (current) setAccess(status);
      })
      .catch(() => {
        if (current) setAccess({ available: false, reason: 'Could not check runner access.' });
      });
    return () => {
      current = false;
    };
  }, [attempt]);

  const load = useCallback(async (force = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    let warning = '';
    try {
      if (force) {
        try {
          await apiService.invalidateRunnerCache();
        } catch {
          warning = 'Could not clear the runner cache. These results may be cached.';
        }
      }
      const data = await apiService.getRunners({});
      setSnapshot({ runners: data.runners ?? [], cache: data.cache, receivedAt: Date.now() });
      setError(warning);
    } catch {
      setError('Could not refresh runners. Please try again.');
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!access?.available) return;
    load();
    const timer = setInterval(() => load(), pollInterval);
    return () => clearInterval(timer);
  }, [access, load]);

  return { access, retryAccess: () => setAttempt((value) => value + 1), snapshot, error, refreshing, load };
}

function LastChecked({ snapshot }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const { cache, receivedAt } = snapshot;
  const checked = receivedAt - (cache?.ageMs ?? 0);
  const age = Math.max(0, Math.floor((now - checked) / 1000));
  return (
    <span className="subtle" title={new Date(checked).toLocaleString()}>
      <Icon name="history" size={15} />
      Checked {age < 60 ? `${age}s` : `${Math.floor(age / 60)}m`} ago
    </span>
  );
}

function FleetSummary({ counts, status, onStatus }) {
  return (
    <div className="fleet-summary">
      {statuses.map(({ key, name, description, color }) => (
        <button
          key={key}
          className="pane fleet-stat"
          aria-pressed={status === key}
          onClick={() => onStatus(key)}
        >
          <div className="fleet-status">
            <StatusIcon value={key} size={21} />
            <b>{name}</b>
            <div className="space" />
            <span>{description}</span>
          </div>
          <div className="fleet-vis">
            <b>
              {counts[key]}
              <small> / {counts.total}</small>
            </b>
            {counts.total <= 20 ? (
              <div aria-hidden="true">
                {Array.from({ length: counts.total }, (_, i) => (
                  <i key={i} className={i < counts[key] ? color : ''} />
                ))}
              </div>
            ) : (
              <div className="capacity-track" aria-hidden="true">
                <i className={color} style={{ width: `${(counts[key] * 100) / counts.total}%` }} />
              </div>
            )}
          </div>
        </button>
      ))}
    </div>
  );
}

function CurrentJob({ runner }) {
  if (runner.status === 'idle') return <span className="quiet">Available</span>;
  if (runner.status === 'offline') return <span className="F">Not connected</span>;
  const job = runner.activeJob;
  if (!job) return <span className="quiet">Running a job</span>;
  const name = job.jobName || job.workflowName || 'Workflow';
  const title = [job.repository, job.workflowName, job.jobName].filter(Boolean).join(' / ') || name;
  const url =
    job.workflowRunUrl ||
    (job.repository &&
      job.workflowRunId &&
      githubRunUrl({
        run: { id: job.workflowRunId },
        repository: { fullName: job.repository },
      }));
  return (
    <div className="job-link" title={title}>
      {job.workflowRunId ? (
        <Link className="ellip" to={runPath(job.workflowRunId)}>
          {name}
        </Link>
      ) : (
        <span className="ellip">{name}</span>
      )}
      {/^https?:\/\//i.test(url) && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title="View on GitHub"
          aria-label={`View ${title} on GitHub`}
        >
          <Icon name="open" size={14} />
        </a>
      )}
    </div>
  );
}

function RunnerRow({ runner, onLabel, onStatus, label, status }) {
  const [expanded, setExpanded] = useState(false);
  const labels = runner.labels ?? [];
  const group = runnerGroup(runner);
  const repo = runner.scope === 'repo' && runner.repo ? `${runner.owner}/${runner.repo}` : '';
  const toggle = () => setExpanded((value) => !value);
  const badge = statuses.find((item) => item.key === runner.status)?.name;
  const labelButton = (text) => (
    <button
      key={text}
      className="pill"
      title={`Filter by label: ${text}`}
      onClick={() => onLabel(text)}
      aria-pressed={label === text}
    >
      <span className="ellip">{text}</span>
    </button>
  );
  return (
    <>
      <tr className="tr tds">
        <td className="tc">
          <button
            title={`Filter by ${badge}`}
            aria-pressed={runner.status === status}
            onClick={() => onStatus(runner.status)}
          >
            <StatusBadge value={runner.status} label={badge} />
          </button>
        </td>
        <td className="tc">
          <button className="machine" onClick={toggle} aria-expanded={expanded} title={runner.name}>
            <Icon name={/mac|darwin/i.test(runner.os) ? 'laptop' : 'server'} size={18} />
            <b className="ellip">{runner.name}</b>
          </button>
        </td>
        <td className="tc">
          <div className="runner-owner">
            <span className="ellip" title={runner.owner}>
              {runner.owner}
            </span>
            {repo && (
              <div className="job-link">
                <Link to={repoPath(repo)} className="ellip" title={repo}>
                  {runner.repo}
                </Link>
                <a
                  href={githubRepoUrl(repo)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="View on GitHub"
                  aria-label={`View ${repo} on GitHub`}
                >
                  <Icon name="open" size={13} />
                </a>
              </div>
            )}
          </div>
        </td>
        <td className="tc">
          <span className="ellip" title={group}>
            {group}
          </span>
        </td>
        <td className="tc">
          <div className="tags">
            {labels.slice(0, 3).map(labelButton)}
            {labels.length > 3 && (
              <button
                className="pill runner-more"
                onClick={toggle}
                aria-expanded={expanded}
                title={labels.slice(3).join(', ')}
              >
                +{labels.length - 3}
              </button>
            )}
            {!labels.length && <span className="quiet">—</span>}
          </div>
        </td>
        <td className="tc">
          <CurrentJob runner={runner} />
        </td>
        <td className="tc">
          <button
            className="runner-disclosure"
            onClick={toggle}
            aria-expanded={expanded}
            aria-label={`Details for ${runner.name}`}
          >
            <Icon name={expanded ? 'chevron' : 'right'} />
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="runner-details">
          <td colSpan={columns.length}>
            <b>{runner.name}</b> · {runner.os || 'Unknown OS'} · {repo || runner.owner} · {group}
            {runner.activeJob && (
              <p>
                {[runner.activeJob.repository, runner.activeJob.workflowName, runner.activeJob.jobName]
                  .filter(Boolean)
                  .join(' / ')}
              </p>
            )}
            {!!labels.length && <div className="tags">{labels.map(labelButton)}</div>}
          </td>
        </tr>
      )}
    </>
  );
}

function Inventory({ runners, cache }) {
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');
  const [group, setGroup] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const search = useRef(null);
  const counts = useMemo(() => countRunners(runners), [runners]);
  const groups = useMemo(() => [...new Set(runners.map(runnerGroup))].sort(), [runners]);
  const visible = filterRunners(runners, { query, status, label, group });
  const onLabel = (text) => {
    setLabel(label === text ? '' : text);
    setShowFilters(true);
  };
  const onStatus = (key) => setStatus(key === status ? 'all' : key);
  const clear = () => {
    setQuery('');
    setLabel('');
    setGroup('');
    setStatus('all');
  };
  const minutes = Math.round((cache?.ttlMs ?? 120000) / 60000);

  useEffect(() => {
    const shortcut = (event) => {
      if (event.key === 'Escape') setShowFilters(false);
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented)
        return;
      if (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
      event.preventDefault();
      search.current?.focus();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <>
      <FleetSummary counts={counts} status={status} onStatus={onStatus} />
      <article className="pane fleet-table">
        <div className="ph">
          <h2>Runner inventory</h2>
          <span className="tag K" aria-live="polite">
            {visible.length}
          </span>
          <div className="space" />
          <label className="search">
            <Icon name="search" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Find a runner or label"
              placeholder="Find a runner or label"
              aria-keyshortcuts="/"
            />
            {!query && <kbd>/</kbd>}
          </label>
          <select
            className="ctrl"
            aria-label="Runner status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            {statuses.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
          <button
            className="ctrl"
            aria-expanded={showFilters}
            aria-controls="runner-filters"
            onClick={() => setShowFilters(!showFilters)}
          >
            <Icon name="sliders" size={16} />
            Filters{(label || group) && ` (${Number(!!label) + Number(!!group)})`}
          </button>
        </div>
        {showFilters && (
          <div className="runner-filters" id="runner-filters">
            <input
              className="ctrl"
              type="search"
              aria-label="Filter by label"
              placeholder="Filter by label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <select
              className="ctrl"
              aria-label="Runner group"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
            >
              <option value="">All groups</option>
              {groups.map((name) => (
                <option key={name}>{name}</option>
              ))}
              {group && !groups.includes(group) && <option>{group}</option>}
            </select>
            <button className="link" onClick={clear}>
              Clear filters
            </button>
          </div>
        )}
        {visible.length ? (
          <div className="table-scroll">
            <table className="tbl runner-list" aria-label="Runner inventory">
              <thead>
                <tr className="tr ths">
                  {columns.map((name) => (
                    <th key={name} className="tc" scope="col">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((runner) => (
                  <RunnerRow
                    key={`${runner.owner}:${runner.scope}:${runner.repo}:${runner.id}`}
                    runner={runner}
                    label={label}
                    onLabel={onLabel}
                    status={status}
                    onStatus={onStatus}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <PageState
            empty={
              runners.length ? 'No runners match your current filters.' : 'No self-hosted runners found.'
            }
          />
        )}
      </article>
      <footer>
        <span>
          <Icon name="info" size={16} />
          {counts.online} online · {counts.idle} idle · {counts.busy} busy
        </span>
        <div className="space" />
        <span title={`Checks for changes every ${pollInterval / 1000} seconds`}>
          Refreshes every {minutes} {minutes === 1 ? 'minute' : 'minutes'}
        </span>
      </footer>
    </>
  );
}

export default function RunnersView() {
  const { org, setOrganizations } = useOrg();
  const { access, retryAccess, snapshot, error, refreshing, load } = useRunnerFleet();
  const runners = useMemo(() => filterRunners(snapshot?.runners ?? [], { org }), [snapshot, org]);
  useEffect(() => {
    if (!snapshot?.runners.length) return;
    const owners = snapshot.runners.map((runner) => runner.owner).filter(Boolean);
    setOrganizations?.((known) => {
      const merged = new Set([...known, ...owners]);
      return merged.size === known.length ? known : [...merged];
    });
  }, [snapshot, setOrganizations]);
  return (
    <div className="app runners">
      <div className="titlebar">
        <div className="heading">
          <h1>Self-hosted runners</h1>
        </div>
        {access?.available && (
          <div className="tools">
            {snapshot && <LastChecked snapshot={snapshot} />}
            <button
              className="ctrl"
              onClick={() => load(true)}
              disabled={refreshing}
              title="Force refresh (bypass cache)"
            >
              <Icon name="refresh" size={16} />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        )}
      </div>
      {access && !access.available ? (
        <article className="pane runner-access">
          <h2>Self-hosted runners unavailable</h2>
          <p>{access.reason || 'Could not verify access to this installation.'}</p>
          {/permission|accessible|unknown/i.test(access.reason || '') && (
            <p>
              Ask an organization admin to verify the GitHub App’s <b>Self-hosted runners (Read)</b>{' '}
              permission.{' '}
              <a
                href="https://docs.github.com/en/apps/maintaining-github-apps/editing-a-github-apps-permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="link"
              >
                GitHub App permissions <Icon name="open" size={14} />
              </a>
            </p>
          )}
          <button className="ctrl" onClick={retryAccess}>
            Retry
          </button>
        </article>
      ) : !snapshot ? (
        <PageState loading={!error} error={error} retry={() => load()} />
      ) : (
        <>
          {error && (
            <div className="error-note" role="alert">
              {error}
            </div>
          )}
          <Inventory key={org} runners={runners} cache={snapshot.cache} />
        </>
      )}
    </div>
  );
}
