import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import apiService from '../../api/apiService';
import {
  Crumbs,
  DailyBars,
  HistoryStrip,
  Icon,
  Legend,
  Pager,
  PageState,
  StatusBadge,
  StatusIcon,
} from '../../common/components/Watch';
import { formatMs, githubRepoUrl, historyPath, percent, runPath, shortDate } from '../../common/utils/runs';
import { FilterButton, StatusFilter, SummaryTag, useTableQuery } from './RunFilters';
import { filterWorkflows, outcomes, pageOf, runMetrics, workflowRows } from './repositoryData';
import useRepositoryRuns from './useRepositoryRuns';
import './repository.css';

const PAGE_SIZE = 10;

function RunOutcomes({ items }) {
  const { passed, failed, decided } = outcomes(items);
  return (
    <div className="splitrow repo-top">
      <article className="pane repo-breakdown">
        <div className="ph">
          <h2>Run outcomes</h2>
          <div className="space" />
          <span className="quiet">All history</span>
        </div>
        <div className="outcome">
          <div className="bigmetric" title="Passed ÷ (passed + failed)">
            {percent(passed, decided)}
            <span>pass rate</span>
          </div>
          <div className="widebar" aria-hidden="true">
            {passed > 0 && <i className="S" style={{ flex: passed }} />}
            {failed > 0 && <i className="F" style={{ flex: failed }} />}
          </div>
          <div className="totals">
            <span>
              <StatusIcon value="success" size={16} />
              {passed} passed
            </span>
            <span>
              <StatusIcon value="failure" size={16} />
              {failed} failed
            </span>
            <div className="space" />
            <b>
              {items.length} {items.length === 1 ? 'run' : 'runs'}
            </b>
          </div>
        </div>
      </article>
      <article className="pane repo-activity">
        <div className="ph">
          <h2>Daily runs</h2>
          <span className="quiet">Last 30 days</span>
          <div className="space" />
          <Legend />
        </div>
        <DailyBars items={items} days={30} className="activity" />
      </article>
    </div>
  );
}

function WorkflowRow({ row, repoName }) {
  const navigate = useNavigate();
  const { name, path, latest, failure, step, items, passed, decided } = row;
  const target = name ? historyPath(repoName, name) : runPath(latest.run.id);
  const label = name || 'Unnamed workflow';
  const rate = decided ? passed / decided : null;
  const tone = rate == null ? 'dim' : rate >= 0.8 ? 'S' : rate >= 0.5 ? 'Q' : 'F';
  const average = useMemo(() => runMetrics(items).average, [items]);
  return (
    <tr
      className="tr tds"
      onClick={(event) => {
        if (!event.target.closest('a,button')) navigate(target);
      }}
    >
      <td className="tc">
        <div className="wfcell">
          <Link to={target} className="ellip" title={path ? `${label} · ${path}` : label}>
            <b>{label}</b>
          </Link>
          {latest ? (
            <small>
              <Link className="mono" to={runPath(latest.run.id)}>
                #{latest.run.number ?? latest.run.id}
              </Link>
              <Icon name="calendar" size={13} />
              {shortDate(latest.run.created_at)}
            </small>
          ) : (
            <small>No runs yet</small>
          )}
        </div>
      </td>
      <td className="tc">{latest ? <StatusBadge value={latest.run} /> : '—'}</td>
      <td className="tc">
        <HistoryStrip items={items} />
      </td>
      <td className="tc" title={`Average duration: ${formatMs(average)}`}>
        {items.length}
      </td>
      <td className="tc">
        <span className={tone} title={`${passed} of ${decided} passed`}>
          {percent(passed, decided)}
        </span>
      </td>
      <td className="tc">
        {failure ? (
          <Link
            className="failtext ellip"
            to={runPath(failure.run.id)}
            title={`#${failure.run.number ?? failure.run.id} · ${step || 'No step recorded'}`}
          >
            {step || 'No step recorded'}
          </Link>
        ) : (
          <span className="dim">—</span>
        )}
      </td>
      <td className="tc">
        <Icon name="right" />
      </td>
    </tr>
  );
}

function Workflows({ rows, repoName }) {
  const [{ query = '', status = '', sort = '', page: requested }, update] = useTableQuery();
  const [open, setOpen] = useState(Boolean(query || status));
  const filtered = filterWorkflows(rows, { query, status, sort });
  const { page, visible } = pageOf(filtered, requested, PAGE_SIZE);
  return (
    <article className="pane wf-table">
      <div className="ph">
        <h2>Workflows</h2>
        <div className="space" />
        <label className="icon-select">
          <Icon name="sort" size={16} />
          <select
            className="ctrl"
            aria-label="Sort workflows"
            value={sort}
            onChange={(e) => update({ sort: e.target.value })}
          >
            <option value="">Last updated</option>
            <option value="name">Name</option>
            <option value="runs">Most runs</option>
            <option value="failures">Most failures</option>
            <option value="rate">Lowest pass rate</option>
          </select>
        </label>
        <FilterButton
          open={open}
          toggle={() => setOpen(!open)}
          count={[query, status].filter(Boolean).length}
        />
      </div>
      {open && (
        <div className="run-filters" id="table-filters">
          <input
            className="ctrl"
            type="search"
            value={query}
            placeholder="Find a workflow or file"
            aria-label="Find a workflow or file"
            onChange={(e) => update({ query: e.target.value })}
          />
          <StatusFilter
            runs={rows.map((row) => row.latest?.run)}
            value={status}
            label="Latest run status"
            onChange={(status) => update({ status })}
          />
          <button className="link" onClick={() => update({ query: '', status: '' })}>
            Clear filters
          </button>
        </div>
      )}
      {visible.length ? (
        <div className="table-scroll">
          <table className="tbl repos-list" aria-label="Workflows">
            <thead>
              <tr className="tr ths">
                <th className="tc" scope="col">
                  Workflow
                </th>
                <th className="tc" scope="col">
                  Latest
                </th>
                <th className="tc" scope="col">
                  Last 10 runs <Icon name="arrow" size={15} />
                </th>
                <th className="tc" scope="col">
                  Runs
                </th>
                <th className="tc" scope="col">
                  Pass rate
                </th>
                <th className="tc" scope="col">
                  Latest failed step
                </th>
                <th className="tc" scope="col" aria-label="History" />
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <WorkflowRow key={row.name ?? ''} row={row} repoName={repoName} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <PageState empty="No workflows match these filters." />
      )}
      <Pager
        page={page}
        pageSize={PAGE_SIZE}
        total={filtered.length}
        unit="workflows"
        onChange={(page) => update({ page })}
      />
    </article>
  );
}

function Repository({ repoName }) {
  const [owner, repo] = repoName.split('/');
  const { items, metadata, loading, error, refresh } = useRepositoryRuns(repoName);
  const workflows = metadata?.repository?.workflows;
  const rows = useMemo(() => workflowRows(items, workflows), [items, workflows]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [message, setMessage] = useState('');
  const url = githubRepoUrl(repoName);

  async function sync() {
    setSyncing(true);
    setSyncError('');
    setMessage('');
    try {
      await apiService.syncWorkflowRuns(repoName);
      await refresh();
      setMessage('Repository sync complete.');
    } catch {
      setSyncError('Could not sync repository runs. Please try again.');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="app repository">
      <Crumbs
        items={[
          { text: 'Workflows', to: '/' },
          { text: owner, to: `/?org=${encodeURIComponent(owner)}` },
          { text: 'Repository' },
        ]}
      />
      <div className="titlebar">
        <div className="heading">
          <h1 className="ellip" title={repoName}>
            {repo || owner}
          </h1>
          {rows.length > 0 && (
            <SummaryTag
              label={`${rows.length} ${rows.length === 1 ? 'workflow' : 'workflows'}`}
              items={items}
            />
          )}
        </div>
        <div className="tools">
          <button className="ctrl" onClick={sync} disabled={syncing || loading}>
            <Icon name="refresh" size={16} />
            {syncing ? 'Syncing…' : 'Sync runs'}
          </button>
          <a className="ctrl accent" href={url} target="_blank" rel="noreferrer">
            <Icon name="open" size={16} />
            View repository
          </a>
        </div>
      </div>
      {syncError && (
        <div className="error-note" role="alert">
          {syncError}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <PageState
        loading={loading && !rows.length}
        error={error}
        retry={refresh}
        empty={rows.length ? '' : 'No workflow runs stored for this repository.'}
      />
      {rows.length > 0 && (
        <>
          <RunOutcomes items={items} />
          <Workflows rows={rows} repoName={repoName} />
          <footer>
            <span>
              <Icon name="history" size={16} />
              Oldest to newest. The outline marks the latest run.
            </span>
            <div className="space" />
            <a className="link" href={url} target="_blank" rel="noreferrer">
              Repository on GitHub <Icon name="open" size={15} />
            </a>
          </footer>
        </>
      )}
    </div>
  );
}

export default function RepositoryView() {
  const { repoName } = useParams();
  return <Repository key={repoName} repoName={repoName} />;
}
