import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { socket } from '../../api/socketService';
import { OrgProvider, useOrg } from '../context/OrgContext';
import { Icon, Logo } from './Icon';
import '../styles/theme.css';
import '../styles/views.css';
import '../styles/controls.css';
import GitHubQuota from './GitHubQuota';

const destinations = [
  ['/', 'flow', 'Workflows'],
  ['/runners', 'terminal', 'Runners'],
  ['/stats', 'stats', 'Statistics'],
  ['/settings', 'settings', 'Settings'],
];

function Header() {
  const { pathname } = useLocation();
  const { org, setOrg, organizations } = useOrg();
  const [connected, setConnected] = useState(socket.connected);
  const [last, setLast] = useState(null);
  useEffect(() => {
    const online = () => setConnected(true);
    const offline = () => setConnected(false);
    const update = () =>
      setLast(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    setConnected(socket.connected);
    socket.on('connect', online);
    socket.on('disconnect', offline);
    socket.on('workflowUpdate', update);
    socket.on('workflowJobsUpdate', update);
    return () => {
      socket.off('connect', online);
      socket.off('disconnect', offline);
      socket.off('workflowUpdate', update);
      socket.off('workflowJobsUpdate', update);
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const active = destinations.find(([path]) => path === pathname)?.[0] || '/';
  const suffix = org ? `?org=${encodeURIComponent(org)}` : '';
  return (
    <header className="topbar">
      <div className="navwrap">
        <Link to="/" className="brand">
          <Logo />
          RunWatch
        </Link>
        <i className="sep" />
        <label className="org">
          <Icon name="org" size={18} />
          <span className="ellip">{org || 'All organizations'}</span>
          <Icon name="chevron" size={15} />
          <select aria-label="Organization" value={org} onChange={(e) => setOrg(e.target.value)}>
            <option value="">All organizations</option>
            {organizations.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <nav aria-label="Main">
          {destinations.map(([path, icon, label]) => (
            <Link
              key={path}
              to={path + (path === '/settings' ? '' : suffix)}
              aria-current={active === path ? 'page' : undefined}
              className={active === path ? 'active' : ''}
            >
              <Icon name={icon} size={18} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="space" />
        {process.env.REACT_APP_DEMO_MODE !== 'true' && <GitHubQuota org={org} />}
        <div className={`live ${connected ? '' : 'offline'}`} role="status">
          <i />
          {connected ? 'Live' : 'Disconnected'}
        </div>
        {last && connected && <span className="updated">Last event {last}</span>}
        <i className="sep" />
        <a
          className="docs"
          href="https://github.com/homeles/RunWatch#readme"
          target="_blank"
          rel="noreferrer"
          aria-label="RunWatch documentation"
          title="Documentation"
        >
          <Icon name="doc" size={19} />
        </a>
      </div>
    </header>
  );
}
export default function Layout({ children }) {
  return (
    <OrgProvider>
      <button className="skip-link" onClick={() => document.getElementById('page-content').focus()}>
        Skip navigation
      </button>
      <Header />
      <main id="page-content" tabIndex={-1}>
        {children}
      </main>
    </OrgProvider>
  );
}
