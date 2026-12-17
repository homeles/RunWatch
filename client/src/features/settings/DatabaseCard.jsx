import React, { useRef, useState } from 'react';
import apiService from '../../api/apiService';
import AdminTokenDialog from '../../common/components/AdminTokenDialog';
import { Icon, PageState, StatusIcon } from '../../common/components/Watch';
import { useAdminToken } from '../../common/context/AdminTokenContext';
import { shortDate } from '../../common/utils/runs';
import SettingsDialog from './SettingsDialog';
import { errorCount, fmt } from './syncState';

const size = (bytes, unit = 'MB') =>
  Number.isFinite(bytes) ? `${(bytes / (unit === 'KB' ? 1024 : 1024 ** 2)).toFixed(1)} ${unit}` : '—';

function download(data) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `runwatch-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function DatabaseCard({ database, onRestored }) {
  const { data: db, loading, error, refresh } = database;
  const [more, setMore] = useState(false);
  const [file, setFile] = useState(null);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const input = useRef(null);
  const demo = process.env.REACT_APP_DEMO_MODE === 'true';
  const { token, setToken } = useAdminToken();
  const updated = db?.lastUpdated?.run?.run?.updated_at;

  async function execute(action, adminToken = token) {
    setNotice(null);
    if (!adminToken) {
      setPending(action);
      return;
    }
    setBusy(action.file ? 'Restoring database…' : 'Creating backup…');
    try {
      if (!action.file) {
        const response = await apiService.createDatabaseBackup(adminToken);
        download(response.data);
        setNotice({ text: 'Database backup created.' });
      } else {
        const backup = JSON.parse(await action.file.text());
        const collections = backup?.data ?? backup;
        if (!collections || Array.isArray(collections) || !Object.values(collections).some(Array.isArray)) {
          throw new Error('This file does not contain database collections.');
        }
        const response = await apiService.restoreDatabaseBackup(backup, adminToken);
        const { collectionsProcessed, documentsRestored, errors = [] } = response.data.stats;
        setNotice({
          text: `Restore finished: ${fmt(collectionsProcessed)} collections processed, ${fmt(documentsRestored)} documents restored, ${errorCount(errors)}.`,
          error: errors.length > 0,
        });
        onRestored();
      }
    } catch (err) {
      if (err.response?.status === 401) {
        setToken('');
        setPending({ ...action, error: 'Invalid or missing admin token. Please re-enter your token.' });
      } else {
        const text =
          err.response?.status === 503
            ? 'Admin access is not configured. Set ADMIN_API_TOKEN on the server.'
            : err instanceof SyntaxError
              ? 'This file is not valid JSON.'
              : err.message || 'Database operation failed.';
        setNotice({ text, error: true });
      }
    } finally {
      setBusy('');
    }
  }

  return (
    <article className="pane db-card">
      <div className="ph">
        <h2>Database</h2>
        {db && (
          <button
            type="button"
            className="link"
            aria-label="Additional database metrics"
            aria-expanded={more}
            onClick={() => setMore(!more)}
          >
            <Icon name="info" size={16} />
          </button>
        )}
        <div className="space" />
        {db && !error && (
          <span className={db.ok ? 'good' : 'warn-inline'}>
            <StatusIcon value={db.ok ? 'success' : 'failure'} size={16} />
            {db.ok ? 'Healthy' : 'Unhealthy'}
          </span>
        )}
      </div>
      <PageState loading={loading && !db} error={error} retry={refresh} />
      {db && (
        <>
          <div className="dbrow">
            <Icon name="db" size={23} />
            <b>{fmt(db.totalWorkflows)}</b> stored runs
          </div>
          <div className="kv">
            <div>
              <span>Data size</span>
              <b>{size(db.dataSize)}</b>
            </div>
            <div>
              <span>Storage used</span>
              <b>{size(db.storageSize)}</b>
            </div>
            <div>
              <span>Collections</span>
              <b>{fmt(db.collections)}</b>
            </div>
            <div>
              <span>Indexes</span>
              <b>{fmt(db.indexes)}</b>
            </div>
            {more && (
              <>
                <div>
                  <span>Average object size</span>
                  <b>{size(db.avgObjSize, 'KB')}</b>
                </div>
                <div>
                  <span>Last update</span>
                  <b title={updated}>{updated ? `${shortDate(updated, true)} UTC` : '—'}</b>
                </div>
              </>
            )}
          </div>
          <div className="dbactions">
            <button className="ctrl" type="button" disabled={demo || !!busy} onClick={() => execute({})}>
              <Icon name="download" size={16} />
              Back up
            </button>
            <button className="ctrl" type="button" disabled={demo || !!busy} onClick={() => input.current.click()}>
              <Icon name="history" size={16} />
              Restore…
            </button>
            <input
              hidden
              disabled={demo}
              type="file"
              ref={input}
              aria-label="Select backup file"
              accept=".json,application/json"
              onChange={(event) => {
                setFile(event.target.files?.[0] || null);
                event.target.value = '';
              }}
            />
          </div>
          <div className="secure">
            <Icon name="lock" size={14} />
            {demo ? 'Backup and restore are disabled in the demo' : 'Admin token required'}
          </div>
          {busy && (
            <div className="secure" role="status">
              {busy}
            </div>
          )}
          {notice && (
            <div className="db-notice" role={notice.error ? 'alert' : 'status'}>
              <span className={notice.error ? 'sync-failed' : 'good'}>{notice.text}</span>
              <button
                type="button"
                className="link"
                aria-label="Dismiss message"
                onClick={() => setNotice(null)}
              >
                <Icon name="close" />
              </button>
            </div>
          )}
        </>
      )}
      {file && (
        <SettingsDialog
          title="Restore database?"
          onClose={() => setFile(null)}
          actions={
            <button
              type="button"
              className="ctrl"
              onClick={() => {
                setFile(null);
                execute({ file });
              }}
            >
              Restore backup
            </button>
          }
        >
          <p>
            Restoring <b>{file.name}</b> replaces the existing collections included in this file. Back up your
            database first.
          </p>
        </SettingsDialog>
      )}
      <AdminTokenDialog
        open={!!pending}
        error={pending?.error || ''}
        onClose={() => setPending(null)}
        onSubmit={(value) => {
          setToken(value);
          setPending(null);
          execute(pending, value);
        }}
      />
    </article>
  );
}
