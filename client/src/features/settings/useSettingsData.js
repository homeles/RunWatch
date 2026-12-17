import { useCallback, useEffect, useRef, useState } from 'react';
import apiService from '../../api/apiService';
import { socket } from '../../api/socketService';
import { isSyncing, withProgress } from './syncState';

// Keep each card usable if an unrelated endpoint is down. Only apply the latest
// read: initial loading, reconnect and manual refresh can overlap.
function useRead(request, message) {
  const latest = useRef(null);
  const [state, setState] = useState({ loading: true, data: null });
  const refresh = useCallback(async () => {
    const sequence = {};
    latest.current = sequence;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const data = await request();
      if (latest.current === sequence) setState({ data, loading: false });
    } catch {
      if (latest.current === sequence)
        setState((previous) => ({ ...previous, loading: false, error: message }));
    }
  }, [request, message]);
  useEffect(() => {
    refresh();
    return () => {
      latest.current = null;
    };
  }, [refresh]);
  return { ...state, refresh };
}

const organizations = async () => (await apiService.getOrganizations()).data || [];
const syncHistory = async () => (await apiService.getSyncHistory()).data || [];
const activeSync = async () => (await apiService.getActiveSync()).data || null;
const databaseStatus = () => apiService.getDatabaseStatus();

export default function useSettingsData() {
  const installs = useRead(
    organizations,
    'Could not load organizations. Check your GitHub App configuration.'
  );
  const history = useRead(syncHistory, 'Could not load sync history.');
  const active = useRead(activeSync, 'Could not verify whether another sync is running.');
  const database = useRead(databaseStatus, 'Could not load database status.');
  const [live, setLive] = useState(null);
  const [limits, setLimits] = useState(null);
  const { refresh: readHistory } = history;
  const { refresh: readActive } = active;
  const { refresh: readDatabase } = database;
  const refresh = useCallback(() => {
    setLive(null);
    readHistory();
    readActive();
    readDatabase();
  }, [readHistory, readActive, readDatabase]);

  useEffect(() => {
    function progress(data) {
      if (data.completed) {
        refresh();
        setLimits(null);
      } else {
        setLive(data);
        if (data.rateLimits) setLimits(data.rateLimits);
      }
    }
    function rateLimit(data) {
      setLimits(data);
    }
    function status(data) {
      setLive((previous) => ({
        ...previous,
        status: data.status === 'resumed' ? 'in_progress' : data.status,
        message: data.message,
      }));
      readHistory();
      readActive();
    }
    // Initial reads already run on mount. Only repeat them after an actual
    // disconnect, not when the first handshake completes during page load.
    let interrupted = false;
    function disconnect() {
      interrupted = true;
    }
    function reconnect() {
      if (!interrupted) return;
      interrupted = false;
      setLimits(null);
      refresh();
    }
    socket.on('disconnect', disconnect);
    socket.on('connect', reconnect);
    socket.on('syncProgress', progress);
    socket.on('rateLimitUpdate', rateLimit);
    socket.on('syncStatus', status);
    return () => {
      socket.off('disconnect', disconnect);
      socket.off('connect', reconnect);
      socket.off('syncProgress', progress);
      socket.off('rateLimitUpdate', rateLimit);
      socket.off('syncStatus', status);
    };
  }, [refresh, readHistory, readActive]);

  const rows = history.data || [];
  const saved = active.data || rows.find(isSyncing);
  // Progress packets do not carry the installation or sync id. Fetch that
  // metadata once on a new sync, not on every workflow or rate-limit event.
  const needsMetadata = Boolean(live && !saved);
  useEffect(() => {
    if (needsMetadata) {
      readHistory();
      readActive();
    }
  }, [needsMetadata, readHistory, readActive]);

  const sync = withProgress(saved, live);
  const current = sync && limits ? { ...sync, results: { ...sync.results, rateLimits: limits } } : sync;
  const running = isSyncing(current);
  useEffect(() => {
    if (!running) return;
    // Failed or interrupted syncs may finish without a completion event.
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [running, refresh]);

  const records = current?._id ? [current, ...rows.filter((sync) => sync._id !== current._id)] : rows;
  return { installs, database, history, active, current, records, refresh };
}
