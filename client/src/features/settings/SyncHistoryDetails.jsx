import React from 'react';
import { Icon, StatusIcon } from '../../common/components/Watch';
import { shortDate } from '../../common/utils/runs';
import SettingsDialog from './SettingsDialog';
import { errorCount, fmt, isSyncing, syncSummary } from './syncState';

export function SyncStatus({ sync }) {
  const { errors, progress } = syncSummary(sync);
  if (sync.status === 'completed') {
    return errors.length ? (
      <span className="warn-inline">
        <Icon name="alert" size={15} />
        {errorCount(errors)}
      </span>
    ) : (
      <span className="good">
        <StatusIcon value="success" size={16} />
        No errors
      </span>
    );
  }
  if (sync.status === 'paused') return <span className="warn-inline">Paused</span>;
  if (isSyncing(sync)) return <span className="sync-live">{progress?.current ?? 0}% complete</span>;
  return <span className="sync-failed">{sync.status === 'interrupted' ? 'Interrupted' : 'Failed'}</span>;
}

export function SyncProgress({ sync }) {
  const { progress } = syncSummary(sync);
  const limits = sync.results?.rateLimits;
  const resume = sync.results?.rateLimitPause?.resumeAt;
  const percent = progress?.current ?? 0;
  return (
    <div className="sync-progress">
      {sync.status === 'paused' && (
        <p className="sync-paused">
          Sync paused.{' '}
          {sync.message ||
            (resume ? `Resumes ${shortDate(resume, true)} UTC.` : 'Waiting for GitHub API limits to reset.')}
        </p>
      )}
      {(progress || isSyncing(sync)) && (
        <>
          <span>
            {sync.status === 'interrupted' ? 'Last progress' : 'Progress'}: {percent}%
          </span>
          <progress aria-label="Sync progress" max="100" value={percent} />
          {progress?.currentRepo && (
            <p>
              {progress.currentRepo}
              {progress.currentWorkflow && ` — ${progress.currentWorkflow}`}
            </p>
          )}
          {progress?.repoIndex != null && progress.totalRepos > 0 && (
            <p>
              Repository {fmt(Math.min(progress.repoIndex + 1, progress.totalRepos))}/
              {fmt(progress.totalRepos)}
              {progress.workflowIndex != null &&
                progress.totalWorkflows > 0 &&
                ` · Workflow ${fmt(progress.workflowIndex + 1)}/${fmt(progress.totalWorkflows)}`}
            </p>
          )}
        </>
      )}
      {limits?.limit != null && (
        <p>
          GitHub API: {fmt(limits.remaining)} / {fmt(limits.limit)} requests remaining
          {limits.resetTime && ` · Resets ${shortDate(limits.resetTime, true)} UTC`}
        </p>
      )}
    </div>
  );
}

export function ResultSummary({ sync }) {
  const { repos, total, workflows, runs, errors } = syncSummary(sync);
  return (
    <div className="sync-results">
      <p>
        Repositories processed: {fmt(repos)}
        {total != null && ` / ${fmt(total)}`}
      </p>
      <p>
        Workflows processed: {fmt(workflows)} · Runs processed: {fmt(runs)}
      </p>
      {sync.results?.error && <p className="sync-failed">{sync.results.error}</p>}
      {errors.length > 0 && (
        <details open>
          <summary>{errorCount(errors)}</summary>
          <ul>
            {errors.map((error, index) => (
              <li key={index}>
                <b>{[error.type, error.name || error.id, error.workflow].filter(Boolean).join(' · ')}</b> —{' '}
                {error.error}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function SyncHistoryDetails({ sync, onClose }) {
  if (!sync) return null;
  return (
    <SettingsDialog title="Sync details" onClose={onClose}>
      <div className="kv">
        <div>
          <span>Organization</span>
          <b>
            {sync.organization?.name}
            {sync.organization?.type && ` (${sync.organization.type})`}
          </b>
        </div>
        <div>
          <span>Status</span>
          <b>
            {sync.status === 'completed' && 'Completed · '}
            <SyncStatus sync={sync} />
          </b>
        </div>
        <div>
          <span>Run limit</span>
          <b>{fmt(sync.config?.maxWorkflowRuns)} per workflow</b>
        </div>
        <div>
          <span>Started</span>
          <b title={sync.startedAt}>{shortDate(sync.startedAt, true)} UTC</b>
        </div>
        {sync.completedAt && (
          <div>
            <span>Finished</span>
            <b title={sync.completedAt}>{shortDate(sync.completedAt, true)} UTC</b>
          </div>
        )}
      </div>
      {sync.status !== 'completed' && <SyncProgress sync={sync} />}
      <ResultSummary sync={sync} />
    </SettingsDialog>
  );
}
