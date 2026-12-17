import React, { useState } from 'react';
import apiService from '../../api/apiService';
import { Icon, PageState, StatusIcon } from '../../common/components/Watch';
import { shortDate } from '../../common/utils/runs';
import DatabaseCard from './DatabaseCard';
import SettingsDialog from './SettingsDialog';
import SyncHistoryDetails, { ResultSummary, SyncProgress, SyncStatus } from './SyncHistoryDetails';
import { errorCount, fmt, isSyncing, matchesInstallation, previousSync, syncSummary } from './syncState';
import useSettingsData from './useSettingsData';
import './settings.css';

const limits = [10, 50, 100, 500, 1000];

function PriorScope({ sync, historyError }) {
  if (historyError) return <p className="sync-paused">Previous sync size and errors are unavailable.</p>;
  if (!sync) return <p>No previous sync for this organization in recent history.</p>;
  const { total, duration, errors } = syncSummary(sync);
  const complete = sync.status === 'completed';
  return (
    <div className="warning">
      <Icon name="alert" size={20} />
      <div>
        <b>
          {complete && total != null
            ? `Last sync covered ${fmt(total)} ${total === 1 ? 'repository' : 'repositories'}`
            : `Last sync ${sync.status}${total != null ? ` · ${fmt(total)} repositories in scope` : ''}`}
        </b>
        <p>
          {duration !== '—' ? `It took ${duration} and reported ` : 'It reported '}
          {errorCount(errors)}. Review the scope before starting another sync.
        </p>
      </div>
    </div>
  );
}

function SyncCard({ installs, history, active, records, current, refresh, onDetails }) {
  const [selectedId, setSelectedId] = useState('');
  const [limit, setLimit] = useState(null);
  const [review, setReview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const organizations = installs.data || [];
  const installation = selectedId
    ? organizations.find((org) => String(org.id) === selectedId)
    : organizations.find((org) => matchesInstallation(records[0], org)) || organizations[0];
  const prior = previousSync(records, installation);
  const previousLimit = prior?.config?.maxWorkflowRuns;
  const choices =
    Number.isInteger(previousLimit) &&
    previousLimit > 0 &&
    previousLimit <= 1000 &&
    !limits.includes(previousLimit)
      ? [...limits, previousLimit].sort((a, b) => a - b)
      : limits;
  const maxWorkflowRuns = limit ?? (choices.includes(previousLimit) ? previousLimit : 100);
  const busy = submitting || isSyncing(current);
  const disabled =
    busy || active.loading || !!active.error || history.loading || !installation || !!installs.error;

  async function confirmSync() {
    if (disabled || !review) return;
    setReview(null);
    setSubmitting(true);
    setResults(null);
    setError('');
    try {
      const response = await apiService.syncGitHubData(review.id, {
        maxWorkflowRuns: review.maxWorkflowRuns,
      });
      setResults(response.results);
    } catch (err) {
      setError(err.message || 'Could not sync GitHub data.');
    } finally {
      setSubmitting(false);
      refresh();
    }
  }

  return (
    <article className="pane sync-card">
      <div className="ph">
        <h2>Sync workflow history</h2>
        <div className="space" />
        {organizations.length > 0 && !installs.error && (
          <span className="good">
            <StatusIcon value="success" size={16} />
            GitHub App connected
          </span>
        )}
      </div>
      <PageState
        loading={installs.loading && !installs.data}
        error={installs.error}
        retry={installs.refresh}
        empty={!organizations.length ? 'No GitHub App installations available.' : ''}
      />
      <div className="inside">
        {organizations.length > 0 && !installs.error && (
          <>
            <p>Import past runs for one organization. Webhooks keep new runs up to date.</p>
            <div className="fields">
              <div className="field">
                <label htmlFor="sync-org">Organization</label>
                <div className="select">
                  <Icon name="org" size={16} />
                  <select
                    id="sync-org"
                    className="ctrl"
                    value={installation?.id || ''}
                    disabled={busy}
                    onChange={(event) => {
                      setSelectedId(event.target.value);
                      setLimit(null);
                    }}
                  >
                    {organizations.map((org) => (
                      <option value={org.id} key={org.id}>
                        {org.account.login}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevron" size={15} />
                </div>
              </div>
              <div className="field">
                <label htmlFor="sync-limit">History per workflow</label>
                <div className="select">
                  <Icon name="history" size={16} />
                  <select
                    id="sync-limit"
                    className="ctrl"
                    value={maxWorkflowRuns}
                    disabled={busy}
                    onChange={(event) => setLimit(Number(event.target.value))}
                  >
                    {choices.map((n) => (
                      <option key={n} value={n}>
                        Last {fmt(n)} runs
                      </option>
                    ))}
                  </select>
                  <Icon name="chevron" size={15} />
                </div>
              </div>
            </div>
            {!busy &&
              (history.loading ? (
                <p>Checking recent syncs…</p>
              ) : (
                <PriorScope sync={prior} historyError={history.error} />
              ))}
          </>
        )}
        {active.error && (
          <div className="error-note" role="alert">
            {active.error}{' '}
            <button type="button" className="link" onClick={active.refresh}>
              Try again
            </button>
          </div>
        )}
        {current && (
          <div className="sync-activity">
            <b>
              {current.status === 'paused' ? 'Paused' : 'Syncing'}
              {current.organization?.name && ` · ${current.organization.name}`}
            </b>
            <SyncProgress sync={current} />
          </div>
        )}
        {error && (
          <div className="error-note" role="alert">
            {error}
          </div>
        )}
        {!busy && results && (
          <div className="sync-activity" role="status">
            <b>Sync completed · {results.organization}</b>
            <ResultSummary sync={{ status: 'completed', results }} />
          </div>
        )}
        {organizations.length > 0 && (
          <div className="actionline">
            {prior && (
              <button type="button" className="link" onClick={() => onDetails(prior)}>
                View previous sync <Icon name="right" size={15} />
              </button>
            )}
            <div className="space" />
            <button
              type="button"
              className="ctrl accent"
              disabled={disabled}
              onClick={() =>
                setReview({
                  id: installation.id,
                  name: installation.account.login,
                  maxWorkflowRuns,
                  prior,
                })
              }
            >
              <Icon name="refresh" size={16} />
              {busy ? 'Sync in progress…' : 'Review sync'}
            </button>
          </div>
        )}
      </div>
      {review && (
        <SettingsDialog
          title="Review sync"
          onClose={() => setReview(null)}
          actions={
            <button type="button" className="ctrl accent" disabled={disabled} onClick={confirmSync}>
              <Icon name="refresh" size={16} />
              Start sync
            </button>
          }
        >
          <p>
            Import up to <b>{fmt(review.maxWorkflowRuns)} runs per workflow</b> across all accessible
            repositories in <b>{review.name}</b>. This can update existing runs and use GitHub API requests.
          </p>
          <PriorScope sync={review.prior} historyError={history.error} />
          {review.prior && (
            <p>
              Previous run limit: {fmt(review.prior.config?.maxWorkflowRuns)} per workflow. Runs processed:{' '}
              {fmt(syncSummary(review.prior).runs)}.
            </p>
          )}
          {busy && <p role="alert">Another sync is already running.</p>}
          {active.error && <p role="alert">{active.error}</p>}
        </SettingsDialog>
      )}
    </article>
  );
}

function SyncTable({ records, history, onDetails, refresh }) {
  return (
    <article className="pane synced">
      <div className="ph">
        <h2>Sync history</h2>
        {!!records.length && <span className="tag">Last {records.length}</span>}
        <div className="space" />
        <button type="button" className="ctrl" onClick={refresh} disabled={history.loading}>
          <Icon name="refresh" size={16} />
          Refresh
        </button>
      </div>
      <PageState
        loading={history.loading && !records.length}
        error={history.error}
        retry={refresh}
        empty={!records.length ? 'No sync history available.' : ''}
      />
      {!!records.length && (
        <div className="table-scroll">
          <table className="tbl sync-list" aria-label="Sync history">
            <thead>
              <tr className="tr ths">
                {[
                  'Organization',
                  'Started · UTC',
                  'Repos scanned',
                  'Run limit',
                  'Runs processed',
                  'Duration',
                  'Completed with',
                ].map((label) => (
                  <th className="tc" scope="col" key={label}>
                    {label}
                  </th>
                ))}
                <th className="tc" scope="col">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((sync) => {
                const { total, runs, duration } = syncSummary(sync);
                const name = sync.organization?.name || '—';
                return (
                  <tr key={sync._id} className="tr tds">
                    <td className="tc">
                      <Icon name="org" size={16} />
                      <b className="ellip" title={name}>
                        {name}
                      </b>
                    </td>
                    <td className="tc" title={sync.startedAt}>
                      {shortDate(sync.startedAt, true)}
                    </td>
                    <td className="tc">{fmt(total)}</td>
                    <td className="tc">{fmt(sync.config?.maxWorkflowRuns)}</td>
                    <td className="tc">{fmt(runs)}</td>
                    <td className="tc">{duration}</td>
                    <td className="tc">
                      <SyncStatus sync={sync} />
                    </td>
                    <td className="tc">
                      <button
                        type="button"
                        className="link"
                        aria-label={`Details for ${name} · ${shortDate(sync.startedAt, true)} UTC`}
                        onClick={() => onDetails(sync)}
                      >
                        Details <Icon name="right" size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

export default function Settings() {
  const data = useSettingsData();
  const [selected, setSelected] = useState(null);
  const selectedSync = selected && (data.records.find((sync) => sync._id === selected._id) || selected);
  return (
    <div className="app settings">
      <div className="titlebar">
        <div className="heading">
          <h1>Settings</h1>
        </div>
        <div className="tools">
          <a
            className="ctrl"
            href="https://github.com/homeles/RunWatch#readme"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="doc" size={16} />
            Documentation
          </a>
        </div>
      </div>
      <div className="splitrow settings-top">
        <SyncCard {...data} onDetails={setSelected} />
        <DatabaseCard database={data.database} onRestored={data.refresh} />
      </div>
      <SyncTable
        records={data.records}
        history={data.history}
        refresh={data.refresh}
        onDetails={setSelected}
      />
      <footer>
        <span>
          <Icon name="info" size={16} />
          Syncs can update existing runs. The database counts each run once.
        </span>
      </footer>
      <SyncHistoryDetails sync={selectedSync} onClose={() => setSelected(null)} />
    </div>
  );
}
