import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import apiService from '../../api/apiService';
import { Icon, PageState, StatusIcon } from '../../common/components/Watch';
import { useOrg } from '../../common/context/OrgContext';
import { countRunners, filterRunners, groupOptions, prepareFleet } from './runnerFilters';
import { fleetPath, MissingSelection, RunnerSearch } from './RunnerNavigation';
import RunnerGroups from './RunnerGroups';
import RunnerTable from './RunnerTable';
import './runners.css';

const statuses = [
  { key: 'idle', name: 'Idle', description: 'Available for work', color: 'S' },
  { key: 'busy', name: 'Busy', description: 'Currently running jobs', color: 'R' },
  { key: 'offline', name: 'Offline', description: 'Not accepting jobs', color: 'F' },
];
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
      setSnapshot({ ...prepareFleet(data), receivedAt: Date.now() });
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

function Inventory({ snapshot, org, selected }) {
  const { groups, cache, coverage, hasHosted } = snapshot;
  const runners = useMemo(() => filterRunners(snapshot.runners, { org }), [snapshot, org]);
  const hosted = useMemo(() => filterRunners(snapshot.hostedRunners, { org }), [snapshot, org]);
  const missing = selected != null && ![...runners, ...hosted].some((row) => row.key === selected);
  const selfUnavailable = !runners.length && (coverage?.selfHostedPartial ?? coverage?.partial);
  const hostedUnavailable = !hosted.length && (coverage?.hostedPartial ?? coverage?.partial);
  const [status, setStatus] = useState('all');
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');
  const [group, setGroup] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const counts = useMemo(() => countRunners(runners), [runners]);
  const options = useMemo(() => groupOptions(runners, groups), [runners, groups]);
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

  return (
    <>
      {missing && <MissingSelection org={org} />}
      {!selfUnavailable && <FleetSummary counts={counts} status={status} onStatus={onStatus} />}
      <article className="pane fleet-table">
        <div className="ph">
          <h2>Self-hosted runners</h2>
          {!selfUnavailable && (
            <span className="tag K" aria-live="polite">
              {visible.length}
            </span>
          )}
          <div className="space" />
          <RunnerSearch
            query={query}
            setQuery={setQuery}
            label="Find a runner or label"
            onEscape={() => setShowFilters(false)}
          />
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
              {options.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
              {group && !options.some(([key]) => key === group) && (
                <option value={group}>Group unavailable</option>
              )}
            </select>
            <button className="link" onClick={clear}>
              Clear filters
            </button>
          </div>
        )}
        {visible.length ? (
          <RunnerTable
            runners={visible}
            groups={groups}
            selected={selected}
            org={org}
            label={label}
            onLabel={onLabel}
            status={status}
            onStatus={onStatus}
          />
        ) : (
          <p className="fleet-empty" role="status">
            {runners.length
              ? 'No runners match your current filters.'
              : selfUnavailable
                ? 'Self-hosted runner data unavailable.'
                : 'No self-hosted runners found.'}
          </p>
        )}
      </article>
      {hasHosted && (
        <article className="pane fleet-table hosted-table">
          <div className="ph">
            <h2>GitHub-hosted larger runners</h2>
            {!hostedUnavailable && <span className="tag K">{hosted.length}</span>}
          </div>
          {hosted.length ? (
            <RunnerTable runners={hosted} groups={groups} selected={selected} org={org} hosted />
          ) : (
            <p className="fleet-empty" role="status">
              {hostedUnavailable ? 'Larger runner data unavailable.' : 'No larger runners found.'}
            </p>
          )}
        </article>
      )}
      <footer>
        {!selfUnavailable && (
          <span>
            <Icon name="info" size={16} />
            Self-hosted: {counts.online} online · {counts.idle} idle · {counts.busy} busy
          </span>
        )}
        <div className="space" />
        <span title={`Checks for changes every ${pollInterval / 1000} seconds`}>
          Refreshes every {minutes} {minutes === 1 ? 'minute' : 'minutes'}
        </span>
      </footer>
    </>
  );
}

function Coverage({ coverage, groups }) {
  if (groups && coverage?.groupWarnings) {
    if (!coverage.groupWarnings.length) return null;
    coverage = { ...coverage, warnings: coverage.groupWarnings };
  }
  if (!coverage?.partial && !coverage?.warnings?.length) return null;
  const summary = 'Some runner data may be incomplete.';
  return coverage.warnings?.length ? (
    <details className="runner-warning">
      <summary>
        {summary} View warnings ({coverage.warnings.length})
      </summary>
      <ul>
        {coverage.warnings.map((warning) => (
          <li key={warning}>{warning}</li>
        ))}
      </ul>
    </details>
  ) : (
    <div className="runner-note Q" role="status">
      <Icon name="alert" size={16} />
      {summary}
    </div>
  );
}

export default function RunnersView() {
  const { org, setOrganizations } = useOrg();
  const [params] = useSearchParams();
  const groups = params.get('view') === 'groups';
  const { access, retryAccess, snapshot, error, refreshing, load } = useRunnerFleet();
  useEffect(() => {
    if (!snapshot?.organizations.length) return;
    setOrganizations?.((known) => {
      const merged = new Set([...known, ...snapshot.organizations]);
      return merged.size === known.length ? known : [...merged];
    });
  }, [snapshot, setOrganizations]);
  return (
    <div className="app runners">
      <h1 className="sr-only">{groups ? 'Runner groups' : 'Runners'}</h1>
      <div className="titlebar">
        <nav className="runner-nav" aria-label="Runner views">
          <Link to={fleetPath(org)} aria-current={groups ? undefined : 'page'}>
            <Icon name="server" size={18} />
            Runners
          </Link>
          <Link to={fleetPath(org, { groups: true })} aria-current={groups ? 'page' : undefined}>
            <Icon name="grid" size={18} />
            Runner groups
          </Link>
        </nav>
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
          <h2>Runners unavailable</h2>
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
          <Coverage coverage={snapshot.coverage} groups={groups} />
          {groups ? (
            <RunnerGroups key={org} snapshot={snapshot} org={org} selected={params.get('group')} />
          ) : (
            <Inventory key={org} snapshot={snapshot} org={org} selected={params.get('runner')} />
          )}
        </>
      )}
    </div>
  );
}
