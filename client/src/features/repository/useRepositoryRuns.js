import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import apiService from '../../api/apiService';
import { useRunEvents } from '../../common/hooks/useRunEvents';
import { repositoryRuns } from './repositoryData';

export default function useRepositoryRuns(repoName, workflowName) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef();
  const pending = useRef();
  const items = useMemo(() => repositoryRuns(records), [records]);

  const refresh = useCallback(async () => {
    clearTimeout(pending.current);
    const id = Symbol('refresh');
    request.current = id;
    setLoading(true);
    try {
      const result = await apiService.getRepoWorkflowRuns(repoName, workflowName);
      if (id !== request.current) return;
      setRecords(result.data);
      setError('');
    } catch {
      if (id === request.current) setError('Could not load workflow runs.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [repoName, workflowName]);

  useEffect(() => {
    refresh();
    return () => {
      request.current = null;
      clearTimeout(pending.current);
    };
  }, [refresh]);

  const remove = (runId) => setRecords((prev) => prev.filter((item) => item.run?.id !== runId));
  useRunEvents((event, payload) => {
    if (event === 'workflowDeleted') {
      if (!items.some((item) => item.run.id === payload.runId)) return;
      remove(payload.runId);
    } else if (event === 'workflowUpdate' || event === 'workflowJobsUpdate') {
      if (payload?.repository?.fullName !== repoName) return;
      if (workflowName && payload.workflow?.name !== workflowName) return;
    }
    // A repository sync emits a burst of updates, one per run. Read the final snapshot once.
    clearTimeout(pending.current);
    pending.current = setTimeout(refresh, 250);
  });

  return { items, metadata: records[0], loading, error, refresh, remove };
}
