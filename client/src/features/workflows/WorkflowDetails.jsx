import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import apiService from '../../api/apiService';
import { Crumbs, Icon, PageState, StatusBadge, StatusIcon } from '../../common/components/Watch';
import { useOrg } from '../../common/context/OrgContext';
import { useRunEvents } from '../../common/hooks/useRunEvents';
import {
  durationMs,
  formatMs,
  githubRunUrl,
  historyPath,
  isActive,
  isFailed,
  repoPath,
  runPath,
  shortDate,
} from '../../common/utils/runs';
import { elapsed, JobSteps, Timeline } from './detailJobs';
import { firstFailure, interval, jobKey, previousRun, timelineRange } from './detailTimeline';
import './detail.css';

function BackButton() {
  const navigate = useNavigate();
  return (
    <button className="ctrl" type="button" onClick={() => navigate(-1)}>
      <Icon name="left" size={16} />
      Back
    </button>
  );
}

function PreviousRun({ id, repo, workflow }) {
  const [previous, setPrevious] = useState(null);
  useEffect(() => {
    if (!repo || !workflow) return;
    let cancelled = false;
    apiService
      .getRepoWorkflowRuns(repo, workflow)
      .then(({ data }) => {
        if (!cancelled) setPrevious(previousRun(data, id));
      })
      .catch(() => {
        // The detail endpoint can still be used when the wider history is unavailable.
        if (!cancelled) setPrevious(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id, repo, workflow]);
  return previous ? (
    <Link className="ctrl" to={runPath(previous.id)} title={`Run #${previous.number ?? previous.id}`}>
      <Icon name="left" size={16} />
      Previous run
    </Link>
  ) : (
    <BackButton />
  );
}

function RunMetadata({ item, failure, history }) {
  const { run, repository } = item;
  const [more, setMore] = useState(false);
  const trigger =
    { schedule: 'Scheduled', workflow_dispatch: 'Manual', pull_request: 'Pull request', push: 'Push' }[
      run.event
    ] || run.event;
  return (
    <article className="pane details">
      <div className="ph">
        <h2>Run details</h2>
      </div>
      <div className="kv">
        {run.head_branch && (
          <div>
            <span>Branch</span>
            <b>
              <Icon name="branch" size={15} />
              <span className="ellip" title={run.head_branch}>
                {run.head_branch}
              </span>
            </b>
          </div>
        )}
        {trigger && (
          <div>
            <span>Trigger</span>
            <b title={run.event}>
              <Icon name="clock" size={15} />
              {trigger}
            </b>
          </div>
        )}
        {run.head_sha && (
          <div>
            <span>Commit</span>
            <b className="mono" title={run.head_sha}>
              {run.head_sha.slice(0, 7)}
            </b>
          </div>
        )}
        <div>
          <span>Started</span>
          <b title={run.created_at}>{run.created_at ? `${shortDate(run.created_at, true)} UTC` : '—'}</b>
        </div>
        <div>
          <span>Elapsed</span>
          <b>{formatMs(durationMs(item))}</b>
        </div>
        {failure && (
          <div>
            <span>Failed job</span>
            <b>
              <span className="ellip" title={failure.job.name}>
                {failure.job.name}
              </span>
            </b>
          </div>
        )}
      </div>
      <div className="details-bottom">
        {history && (
          <Link className="link" to={history}>
            View workflow history <Icon name="arrow" size={15} />
          </Link>
        )}
        <div className="space" />
        {repository?.url && (
          <a
            className="link"
            href={repository.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View repository on GitHub"
            title="View repository on GitHub"
          >
            <Icon name="repo" />
          </a>
        )}
        <button
          className="link"
          type="button"
          title={`Last updated: ${run.updated_at || 'Unknown'}`}
          aria-label="Show update and navigation details"
          aria-expanded={more}
          aria-controls="run-extra"
          onClick={() => setMore(!more)}
        >
          <Icon name="info" />
        </button>
      </div>
      <div id="run-extra" hidden={!more}>
        <p>Last updated: {run.updated_at ? `${shortDate(run.updated_at, true)} UTC` : '—'}</p>
        {run.event && <p>Event: {run.event}</p>}
        <BackButton />
      </div>
    </article>
  );
}

function RunView({ item }) {
  const { run, repository, workflow, jobs = [] } = item;
  const repo = repository?.fullName;
  const { reportRunOrg } = useOrg();
  useEffect(() => {
    if (repo) reportRunOrg(repo.split('/')[0]);
  }, [reportRunOrg, repo]);
  const history = repo && workflow?.name ? historyPath(repo, workflow.name) : null;
  const runUrl = /^https?:\/\//i.test(run.url) ? run.url : repo ? githubRunUrl(item) : null;
  const title = `Run #${run.number ?? run.id}`;
  const live = isActive(run);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);

  const failure = isFailed(run) || jobs.some(isFailed) ? firstFailure(jobs) : null;
  const step = failure?.step;
  const failedRef = useRef(null);
  const [expanded, setExpanded] = useState([]);
  const [focusRequest, setFocusRequest] = useState(null);
  const running = jobs.findIndex((job) => job.status === 'in_progress');
  const initial =
    running >= 0
      ? running
      : Math.max(
          0,
          jobs.findIndex((job) => job.steps?.length)
        );
  const defaultJob = jobs.length ? (failure?.key ?? jobKey(jobs[initial], initial)) : null;
  const failedStepId = step ? `${failure.key}:${step.number ?? step.name}` : null;
  useEffect(() => {
    if (!defaultJob) return;
    setExpanded((current) => (current.includes(defaultJob) ? current : [...current, defaultJob]));
    if (failedStepId) setFocusRequest({ scroll: false });
  }, [defaultJob, failedStepId]);
  useEffect(() => {
    if (!focusRequest || !failedRef.current) return;
    failedRef.current.focus({ preventScroll: true });
    if (focusRequest.scroll) failedRef.current.scrollIntoView?.({ block: 'center' });
  }, [focusRequest]);

  function jumpToStep() {
    setExpanded((current) => (current.includes(failure.key) ? current : [...current, failure.key]));
    setFocusRequest({ scroll: true });
  }
  function toggle(key) {
    setExpanded((current) => (current.includes(key) ? current.filter((k) => k !== key) : [...current, key]));
  }
  const liveEnd = live ? now : undefined;
  const stepSpan = step && interval(step);
  return (
    <>
      <Crumbs
        items={[
          { text: 'Workflows', to: '/' },
          ...(repo ? [{ text: repository.name || repo.split('/').pop(), to: repoPath(repo) }] : []),
          ...(history ? [{ text: workflow.name, to: history }] : []),
          { text: title },
        ]}
      />
      <div className="titlebar">
        <div className="heading">
          <h1>{title}</h1>
          <StatusBadge value={run} />
        </div>
        <div className="tools">
          <PreviousRun id={run.id} repo={repo} workflow={workflow?.name} />
          {runUrl && (
            <a className="ctrl accent" href={runUrl} target="_blank" rel="noopener noreferrer">
              <Icon name="open" size={16} />
              View on GitHub
            </a>
          )}
        </div>
      </div>
      {(failure || isFailed(run)) && (
        <div className="failure-banner">
          <StatusIcon value="failure" size={23} />
          <b title={step?.name || failure?.job.name}>{step?.name || failure?.job.name || 'Run failed'}</b>
          {step ? (
            <span>
              failed in <span className="mono">{failure.job.name}</span>
              {step.number != null && ` · Step ${step.number}`}
              {stepSpan && ` · ${elapsed(stepSpan)}`}
            </span>
          ) : (
            <span>{failure ? 'Job failed. ' : ''}No failed step was reported.</span>
          )}
          <div className="space" />
          {step && (
            <button className="link" type="button" onClick={jumpToStep}>
              Jump to failed step <Icon name="down" size={15} />
            </button>
          )}
        </div>
      )}
      <Timeline
        jobs={jobs}
        range={timelineRange(item, now)}
        liveEnd={liveEnd}
        expanded={expanded}
        toggle={toggle}
      />
      <div className="splitrow execution">
        <div className="detail-panels">
          {jobs.map((job, i) => {
            const key = jobKey(job, i);
            return (
              expanded.includes(key) && (
                <JobSteps
                  key={key}
                  job={job}
                  panelId={`job-${key}`}
                  runUrl={runUrl}
                  liveEnd={liveEnd}
                  failedRef={key === failure?.key ? failedRef : undefined}
                />
              )
            );
          })}
          {!expanded.length && jobs.length > 0 && (
            <p className="detail-empty">Select a job in the timeline to show its steps.</p>
          )}
        </div>
        <RunMetadata item={item} failure={failure} history={history} />
      </div>
    </>
  );
}

function RunPage({ id }) {
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((current) => current + 1);
  useRunEvents((event, payload) => {
    if (
      event === 'connect' ||
      event === 'reconnect' ||
      event === 'workflowBulkUpdate' ||
      String(payload?.run?.id ?? payload?.runId) === id
    )
      refresh();
  });
  useEffect(() => {
    let cancelled = false;
    setError('');
    apiService
      .getWorkflowRunById(id)
      .then((data) => {
        if (cancelled) return;
        setItem(data);
        if (!data?.run) setError('Workflow run not found.');
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            err.response?.status === 404 ? 'Workflow run not found.' : 'Could not load workflow details.'
          );
      });
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  return (
    <div className="app detail-run">
      {error && <BackButton />}
      <PageState loading={!item && !error} error={error} retry={refresh} />
      {!error && item?.run && <RunView item={item} />}
    </div>
  );
}

export default function WorkflowDetails() {
  const { id } = useParams();
  return <RunPage key={id} id={id} />;
}
