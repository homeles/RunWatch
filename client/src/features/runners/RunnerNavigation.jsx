import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../common/components/Watch';

export function fleetPath(org, { groups = false, group, runner } = {}) {
  const params = new URLSearchParams();
  if (groups || group != null) params.set('view', 'groups');
  if (org) params.set('org', org);
  if (group != null) params.set('group', group);
  if (runner != null) params.set('runner', runner);
  const query = params.toString();
  return query ? `/runners?${query}` : '/runners';
}

// A refresh must not move the page while someone is reading an expanded row.
export function RowLink({ expanded, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    if (expanded) ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [expanded]);
  return <Link ref={ref} aria-expanded={expanded} {...props} />;
}

export function MissingSelection({ org, groups = false }) {
  return (
    <div className="runner-note" role="status">
      <Icon name="info" size={16} />
      This {groups ? 'runner group' : 'runner'} is no longer visible in this scope.
      <Link className="link" to={fleetPath(org, { groups })}>
        Dismiss
      </Link>
    </div>
  );
}

export function RunnerSearch({ query, setQuery, label, onEscape }) {
  const search = useRef(null);
  useEffect(() => {
    const shortcut = (event) => {
      if (event.key === 'Escape') onEscape?.();
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented)
        return;
      if (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
      event.preventDefault();
      search.current?.focus();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [onEscape]);
  return (
    <label className="search">
      <Icon name="search" />
      <input
        ref={search}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={label}
        placeholder={label}
        aria-keyshortcuts="/"
      />
      {!query && <kbd>/</kbd>}
    </label>
  );
}
