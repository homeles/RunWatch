import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import apiService from '../../api/apiService';
import { Icon, Legend, PageState } from '../../common/components/Watch';
import { useOrg } from '../../common/context/OrgContext';
import { formatMs, percent, repoPath, shortDate } from '../../common/utils/runs';
import { dailyOutcomes, passRate, sortRepositories, statisticsCsv, summarizeStats } from './statistics';
import './statistics.css';

const ranges = [0, 7, 30, 90];
const rangeName = (days) => (days ? `Last ${days} days` : 'All history');
const format = (count) => count.toLocaleString('en-US');
const quantity = (n, word, plural = `${word}s`) => `${format(n)} ${n === 1 ? word : plural}`;
const rateLabel = (row) => percent(row.successfulRuns, row.successfulRuns + row.failedRuns);
const barWidth = (row) => `${(passRate(row) ?? 0) * 100}%`;
const previewCount = 4;

function exportCsv(repos, days, legacy) {
  const blob = new Blob([statisticsCsv(repos, legacy)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `runwatch-statistics-${days ? `${days}d` : 'all-history'}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Metrics({ totals, organizations, repos, legacy }) {
  const orgCount = quantity(organizations.length, 'organization');
  return (
    <article className="pane statsline">
      <div className="metric">
        <div>{legacy ? 'Reported runs' : 'Stored runs'}</div>
        <b>{format(totals.totalRuns)}</b>
        <small>
          {orgCount} · {quantity(repos.length, 'repository', 'repositories')}
        </small>
      </div>
      <div className="metric">
        <div>Passed</div>
        <b className="S">{format(totals.successfulRuns)}</b>
        <small>Across {orgCount}</small>
      </div>
      <div className="metric">
        <div>Failed</div>
        <b className="F">{format(totals.failedRuns)}</b>
        <small>
          {legacy
            ? 'Reported failures only'
            : `Includes ${quantity(totals.startupFailures, 'startup failure')}`}
        </small>
      </div>
      <div className="metric">
        <div>Pass rate</div>
        <b className="R">{rateLabel(totals)}</b>
        <small>Based on {quantity(totals.successfulRuns + totals.failedRuns, 'run')}</small>
      </div>
    </article>
  );
}

function DailyOutcomes({ series }) {
  const peak = Math.max(2, ...series.map((day) => day.passed + day.failed));
  const intervals = peak < 5 ? 2 : 4;
  const step = Math.ceil(peak / intervals);
  const scale = step * intervals;
  return (
    <article className="pane daily">
      <div className="ph">
        <h2>Daily outcomes</h2>
        <span className="quiet">Last {series.length} days</span>
        <div className="space" />
        <Legend />
      </div>
      <div className="bars statday" role="group" aria-label={`Last ${series.length} days in UTC`}>
        {Array.from({ length: intervals + 1 }, (_, index) => (
          <div
            className="gridline"
            key={index}
            style={{ bottom: `${(index * 100) / intervals}%` }}
            aria-hidden="true"
          >
            <span>{index * step}</span>
          </div>
        ))}
        <div className="bars-in">
          {series.map(({ date, passed, failed }, index) => {
            const label = `${date} UTC: ${format(passed)} passed, ${format(failed)} failed`;
            const showDate = index === series.length - 1 || (index % 3 === 0 && index < series.length - 2);
            return (
              <div className="col" key={date} title={label} role="img" aria-label={label}>
                {passed > 0 && <div className="piece S" style={{ height: `${(passed * 100) / scale}%` }} />}
                {failed > 0 && <div className="piece F" style={{ height: `${(failed * 100) / scale}%` }} />}
                {showDate && <div className="xlab">{shortDate(date)}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </article>
  );
}

function OrganizationRates({ organizations, days, onRefresh }) {
  return (
    <article className="pane rates">
      <div className="ph">
        <h2>Pass rate by organization</h2>
        <div className="space" />
        <span className="quiet">{rangeName(days)}</span>
        <button
          className="stats-refresh"
          aria-label="Refresh statistics"
          title="Refresh statistics"
          onClick={onRefresh}
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>
      <div className="orgstats">
        {organizations.map((row) => (
          <div key={row.name} className="orow">
            <div>
              <b className="ellip" title={row.name}>
                {row.name}
              </b>
              <small>
                {format(row.successfulRuns)} of {format(row.successfulRuns + row.failedRuns)} passed
              </small>
              <div className="space" />
              <strong>{rateLabel(row)}</strong>
            </div>
            <div className="mini-track">
              <div className="S" style={{ width: barWidth(row) }} />
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

function RepositoryRow({ repo }) {
  const [owner, name] = repo._id.split('/');
  const title =
    repo.avgDuration == null ? repo._id : `${repo._id} · Average duration: ${formatMs(repo.avgDuration)}`;
  return (
    <tr className="tr tds">
      <td className="tc">
        <Link className="machine" title={title} aria-label={repo._id} to={repoPath(repo._id)}>
          <Icon name="repo" />
          <b className="ellip">{name || repo._id}</b>
        </Link>
      </td>
      <td className="tc">
        <span className="ellip" title={owner}>
          {owner}
        </span>
      </td>
      <td className="tc">{format(repo.totalRuns)}</td>
      <td className="tc">{format(repo.successfulRuns)}</td>
      <td className="tc">
        <span className="F">{format(repo.failedRuns)}</span>
      </td>
      <td className="tc">
        <span className="meter-stat">
          <span className="bar-bg">
            <i style={{ width: barWidth(repo) }} />
          </span>
          {rateLabel(repo)}
        </span>
      </td>
      <td className="tc">
        <Icon name="right" />
      </td>
    </tr>
  );
}

function RepositoryList({ repos, sort, onSort, totals, legacy }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? repos : repos.slice(0, previewCount);
  const columns = [
    'Repository',
    'Organization',
    legacy ? 'Reported runs' : 'Stored runs',
    'Passed',
    'Failed',
    'Pass rate',
    '',
  ];
  return (
    <>
      <article className="pane ranked">
        <div className="ph">
          <h2>Repositories</h2>
          <span className="tag K">{format(repos.length)}</span>
          <div className="space" />
          <label className="stats-select">
            <Icon name="sort" size={16} />
            <select
              className="ctrl"
              aria-label="Sort repositories"
              value={sort}
              onChange={(e) => onSort(e.target.value)}
            >
              <option value="failed">Most failures</option>
              <option value="total">Most runs</option>
              <option value="rate">Lowest pass rate</option>
              <option value="name">Repository A–Z</option>
            </select>
          </label>
        </div>
        <div className="table-scroll">
          <table className="tbl stat-list" aria-label="Repository statistics" id="repository-statistics">
            <thead>
              <tr className="tr ths">
                {columns.map((label) => (
                  <th className="tc" key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((repo) => (
                <RepositoryRow key={repo._id} repo={repo} />
              ))}
            </tbody>
          </table>
        </div>
      </article>
      <footer>
        <span>
          <Icon name="info" size={16} />
          Pass rate = passed ÷ (passed + failed).{' '}
          {!legacy &&
            `Excludes ${format(totals.skippedRuns)} skipped, ${format(totals.cancelledRuns)} cancelled and ${format(totals.activeRuns)} active.`}
        </span>
        <div className="space" />
        {repos.length > previewCount && (
          <button
            className="link"
            aria-controls="repository-statistics"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? `Show top ${previewCount}` : `All ${format(repos.length)} repositories`}
            <Icon name={expanded ? 'up' : 'arrow'} size={15} />
          </button>
        )}
      </footer>
    </>
  );
}

export default function RepositoryStats() {
  const { org, setOrganizations } = useOrg();
  const [days, setDays] = useState(0);
  const [sort, setSort] = useState('failed');
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const retry = () => setRefresh((value) => value + 1);

  useEffect(() => {
    let current = true;
    setResult(null);
    apiService
      .getWorkflowStats(days)
      .then((data) => {
        if (!current) return;
        // The Pages demo's fixture calls the same collection `repositories`.
        if (!data.repoStats && data.repositories) {
          const recentRuns = data.repositories.flatMap((repo) =>
            (repo.recentRuns || []).map((run) => ({ run, repository: { fullName: repo._id } }))
          );
          data = { ...data, repoStats: data.repositories, recentRuns };
        }
        setResult({ data, receivedAt: Date.now() });
      })
      .catch(() => {
        if (current) setResult({ error: 'Could not load workflow statistics.' });
      });
    return () => {
      current = false;
    };
  }, [days, refresh]);

  const data = result?.data;
  const legacy = !!data && !Array.isArray(data.daily);
  const reportedDays = legacy ? 0 : days;
  useEffect(() => {
    if (!data?.repoStats?.length) return;
    const owners = data.repoStats.map((row) => row._id?.split('/')[0]).filter(Boolean);
    setOrganizations?.((known) => [...new Set([...known, ...owners])]);
  }, [data, setOrganizations]);
  const summary = useMemo(() => summarizeStats(data?.repoStats, org), [data, org]);
  const repos = useMemo(() => sortRepositories(summary.repos, sort), [summary.repos, sort]);
  const series = useMemo(
    () => data && dailyOutcomes(data, org, days, result.receivedAt),
    [data, org, days, result]
  );

  return (
    <div className="app stats">
      <div className="titlebar">
        <div className="heading">
          <h1>Statistics</h1>
        </div>
        <div className="tools">
          <label className="stats-select">
            <Icon name="calendar" size={16} />
            <select
              className="ctrl"
              aria-label="Statistics date range"
              value={reportedDays}
              disabled={legacy}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {ranges.map((range) => (
                <option key={range} value={range}>
                  {rangeName(range)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="ctrl"
            disabled={!repos.length}
            onClick={() => exportCsv(repos, reportedDays, legacy)}
          >
            <Icon name="download" size={16} />
            Export CSV
          </button>
        </div>
      </div>
      {legacy && (
        <p className="notice">
          This server reports all history only. Reported totals exclude skipped and cancelled runs.
        </p>
      )}
      <PageState
        loading={!result}
        error={result?.error}
        retry={retry}
        empty={data && !repos.length ? 'No runs in this organization or date range.' : ''}
      />
      {!!repos.length && (
        <>
          <Metrics {...summary} legacy={legacy} />
          <div className="splitrow stat-top">
            <DailyOutcomes series={series} />
            <OrganizationRates organizations={summary.organizations} days={reportedDays} onRefresh={retry} />
          </div>
          <RepositoryList
            key={`${org}:${days}`}
            repos={repos}
            sort={sort}
            onSort={setSort}
            totals={summary.totals}
            legacy={legacy}
          />
        </>
      )}
    </div>
  );
}
