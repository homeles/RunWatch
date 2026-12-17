import React from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../../common/components/Watch';
import { githubRepoUrl, githubRunUrl, repoPath, runPath, statusInfo } from '../../common/utils/runs';
import { groupScope, organizationPreview, runnerGroup } from './runnerFilters';
import { fleetPath, RowLink } from './RunnerNavigation';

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

function RunnerGroupLink({ runner, group, org }) {
  if (!group) return <span className="quiet">{runnerGroup(runner)}</span>;
  const scope = groupScope(group);
  return (
    <Link
      className="runner-group-link"
      to={fleetPath(org, { group: group.key })}
      title={`${group.name} · ${scope}`}
      aria-label={`${group.name} · ${scope}`}
    >
      <span>{group.name}</span>
      <span className="quiet">{group.scope === 'enterprise' ? 'Enterprise' : 'Organization'}</span>
    </Link>
  );
}

function RunnerRow({ runner, group, org, expanded, hosted, label, status, onLabel, onStatus }) {
  const { name, organizations } = runner;
  const labels = runner.labels ?? [];
  const repo = runner.scope === 'repo' && runner.repo ? `${runner.owner}/${runner.repo}` : '';
  const to = fleetPath(org, { runner: expanded ? null : runner.key });
  const icon = hosted ? 'cloud' : /mac|darwin/i.test(runner.os) ? 'laptop' : 'server';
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
      <tr className={`tr tds${expanded ? ' is-expanded' : ''}`}>
        <td className="tc">
          {hosted ? (
            <span className="hosted-status">{runner.status || 'Unknown'}</span>
          ) : (
            <button
              title={`Filter by ${statusInfo(runner.status)[0]}`}
              aria-pressed={runner.status === status}
              onClick={() => onStatus(runner.status)}
            >
              <StatusBadge value={runner.status} />
            </button>
          )}
        </td>
        <td className="tc">
          <RowLink className="machine" to={to} expanded={expanded}>
            <Icon name={icon} size={18} />
            <b>{name}</b>
          </RowLink>
        </td>
        <td className="tc" data-column="Organizations">
          <div className="runner-owner">
            <span title={organizations.join(', ')}>
              {organizationPreview(organizations, org, 3) || 'Not reported'}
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
        <td className="tc" data-column="Group">
          <RunnerGroupLink runner={runner} group={group} org={org} />
        </td>
        {hosted ? (
          <>
            <td className="tc" data-column="Platform">
              {runner.platform || 'Unknown'}
            </td>
            <td className="tc" data-column="Maximum">
              {runner.maximumRunners ?? 'Unknown'}
            </td>
          </>
        ) : (
          <>
            <td className="tc" data-column="Labels">
              <div className="tags">
                {labels.slice(0, 3).map(labelButton)}
                {labels.length > 3 && (
                  <Link
                    className="pill runner-more"
                    to={to}
                    aria-expanded={expanded}
                    title={labels.slice(3).join(', ')}
                  >
                    +{labels.length - 3}
                  </Link>
                )}
                {!labels.length && <span className="quiet">—</span>}
              </div>
            </td>
            <td className="tc" data-column="Current job">
              <CurrentJob runner={runner} />
            </td>
          </>
        )}
        <td className="tc">
          <Link
            className="runner-disclosure"
            to={to}
            aria-expanded={expanded}
            aria-label={`Details for ${name}`}
          >
            <Icon name={expanded ? 'chevron' : 'right'} />
          </Link>
        </td>
      </tr>
      {expanded && (
        <tr className="runner-details">
          <td colSpan={7}>
            <b>{name}</b> · {hosted ? runner.platform || 'Unknown platform' : runner.os || 'Unknown OS'}
            {repo && ` · ${repo}`}
            {runner.scope === 'enterprise' && ` · Enterprise${runner.owner ? ` · ${runner.owner}` : ''}`}
            {hosted &&
              ` · Public IP: ${runner.publicIpEnabled == null ? 'Unknown' : runner.publicIpEnabled ? 'Enabled' : 'Disabled'}`}
            <p>Organizations: {organizations.join(', ') || 'Not reported'}</p>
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

export default function RunnerTable({ runners, groups, selected, hosted = false, ...controls }) {
  const columns = [
    'Status',
    'Runner',
    'Organizations',
    'Group',
    ...(hosted ? ['Platform', 'Maximum runners'] : ['Labels', 'Current job']),
    '',
  ];
  return (
    <div className="table-scroll">
      <table
        className={`tbl runner-list${hosted ? ' hosted-list' : ''}`}
        aria-label={hosted ? 'GitHub-hosted larger runners' : 'Runner inventory'}
      >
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
          {runners.map((runner) => (
            <RunnerRow
              key={runner.key}
              runner={runner}
              group={groups.get(runner.groupKey)}
              expanded={runner.key === selected}
              hosted={hosted}
              {...controls}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
