import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, StatusBadge } from '../../common/components/Watch';
import { inOrganization, organizationPreview } from './runnerFilters';
import { fleetPath, MissingSelection, RowLink, RunnerSearch } from './RunnerNavigation';
import {
  organizationAccess,
  policyUrl,
  publicAccess,
  repositoryAccess,
  repositorySummary,
  workflowAccess,
} from './runnerPolicies';
import './runnerGroups.css';

function PolicyLinks({ items, workflow = false }) {
  if (!items?.length) return null;
  function item(value) {
    const url = policyUrl(value, workflow);
    return (
      <li key={value}>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {value} <Icon name="open" size={12} />
          </a>
        ) : (
          value
        )}
      </li>
    );
  }
  return (
    <div className="policy-links">
      <ul>{items.slice(0, 4).map(item)}</ul>
      {items.length > 4 && (
        <details>
          <summary>{items.length - 4} more</summary>
          <ul>{items.slice(4).map(item)}</ul>
        </details>
      )}
    </div>
  );
}

function PolicyRow({ policy, selectedOrg, enterprise = false, parent }) {
  const sharedRestriction =
    parent?.workflowRestricted &&
    policy.workflowRestricted &&
    Array.isArray(parent.workflows) &&
    Array.isArray(policy.workflows) &&
    parent.workflows.length === policy.workflows.length &&
    parent.workflows.every((path, i) => path === policy.workflows[i]);
  const selected = selectedOrg && policy.org?.toLowerCase() === selectedOrg.toLowerCase();
  const unavailable =
    !enterprise &&
    policy.visibility == null &&
    policy.allowsPublic == null &&
    policy.workflowRestricted == null;
  return (
    <div className="policy-row">
      <div className="policy-owner">
        <b>{enterprise ? 'Enterprise policy' : policy.org}</b>
        {selected && <span className="tag R">Selected scope</span>}
        {policy.selfHostedKnown === false && (
          <span className="quiet">Self-hosted membership unavailable</span>
        )}
        {policy.hostedKnown === false && <span className="quiet">Larger runner membership unavailable</span>}
      </div>
      {unavailable ? (
        <span className="quiet policy-missing">Repository and workflow policies unavailable</span>
      ) : (
        <>
          <div>
            {!enterprise && <div>{repositoryAccess(policy)}</div>}
            <span className={enterprise ? '' : 'quiet'}>{publicAccess(policy.allowsPublic)}</span>
            {policy.visibility === 'selected' && <PolicyLinks items={policy.repositories} />}
          </div>
          <div>
            {sharedRestriction ? 'Same as enterprise' : workflowAccess(policy)}
            {!sharedRestriction && policy.workflowRestricted && (
              <PolicyLinks items={policy.workflows} workflow />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Members({ org, rows, unknown, hosted = false }) {
  return (
    <section className="group-members">
      <h3>
        <Icon name={hosted ? 'cloud' : 'server'} />
        {hosted ? 'GitHub-hosted larger runners' : 'Self-hosted runners'}
      </h3>
      {rows.length ? (
        <ul>
          {rows.map((runner) => (
            <li key={runner.key}>
              <Link className="group-member" to={fleetPath(org, { runner: runner.key })}>
                <span>{runner.name}</span>
                {hosted ? (
                  <span className="quiet">{runner.status}</span>
                ) : (
                  <StatusBadge value={runner.status} />
                )}
                <Icon name="right" size={15} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <span className="quiet">{unknown ? 'Membership unavailable' : 'No members'}</span>
      )}
    </section>
  );
}

function GroupDetails({ group, id, org, selfPartial, hostedPartial }) {
  return (
    <div className="group-details" id={id}>
      <section className="group-access">
        <h3>
          <Icon name="org" />
          Organization access
        </h3>
        {org && group.access.length > 1 && (
          <div className="quiet">Showing all known policies for this group.</div>
        )}
        {group.accessPartial && <div className="group-caution">Organization access may be incomplete.</div>}
        {group.scope === 'enterprise' && <PolicyRow policy={group} enterprise />}
        {group.access.map((policy) => (
          <PolicyRow
            key={policy.org}
            policy={policy}
            selectedOrg={org}
            parent={group.scope === 'enterprise' ? group : null}
          />
        ))}
        {!group.access.length && (
          <span className="quiet">
            {group.accessMode === 'selected' && !group.accessPartial
              ? 'No organizations selected'
              : 'No organization-level policies available'}
          </span>
        )}
        {group.networkConfigurationId && (
          <div className="quiet">Network configuration: {group.networkConfigurationId}</div>
        )}
      </section>
      <div className="group-roster">
        {(selfPartial || hostedPartial) && <div className="group-caution">Membership may be incomplete.</div>}
        <Members org={org} rows={group.selfHosted} unknown={selfPartial} />
        <Members org={org} rows={group.hosted} unknown={hostedPartial} hosted />
      </div>
    </div>
  );
}

function MemberCount({ rows, partial, hosted = false }) {
  return (
    <span className="member-count">
      <Icon name={hosted ? 'cloud' : 'server'} size={15} />
      {hosted ? 'GitHub-hosted' : 'Self-hosted'}
      <b>{partial ? (rows.length ? `${rows.length}+` : 'Unknown') : rows.length}</b>
    </span>
  );
}

function GroupRow({ group, org, expanded }) {
  const id = useId();
  const { organizations, access, membersPartial } = group;
  const enterprise = group.scope === 'enterprise';
  // One authoritative roster can be complete even when an individual organization cannot read it.
  const selfPartial =
    group.selfHostedPartial ?? (membersPartial || access.some((item) => item.selfHostedKnown === false));
  const hostedPartial =
    group.hostedPartial ?? (membersPartial || access.some((item) => item.hostedKnown === false));
  const mode = organizationAccess(group);
  return (
    <section className="group-row">
      <RowLink
        className="group-grid group-toggle"
        expanded={expanded}
        aria-controls={expanded ? id : undefined}
        to={fleetPath(org, { groups: true, group: expanded ? null : group.key })}
      >
        <span className="group-key">
          <b>{group.name}</b>
          <span className="group-scope">
            <span className={enterprise ? 'tag R' : 'tag K'}>
              {enterprise ? 'Enterprise' : 'Organization'}
            </span>
            {enterprise && group.owner}
            {group.isDefault && group.name !== 'Default' && <span>Default</span>}
          </span>
        </span>
        <span className="group-orgs">
          {organizations.length > 0 && <span>{organizationPreview(organizations, org, 3)}</span>}
          {mode && <span className={organizations.length ? 'quiet' : ''}>{mode}</span>}
        </span>
        <span className="group-repos">
          {repositorySummary(access)}
          {group.workflowRestricted && (
            <span className="group-restricted">
              {group.workflows?.length
                ? `Restricted to ${group.workflows.length} workflow${group.workflows.length === 1 ? '' : 's'}`
                : workflowAccess(group)}
            </span>
          )}
          {group.allowsPublic != null && (
            <span className="quiet">
              {enterprise && group.allowsPublic
                ? 'Enterprise permits public repositories'
                : publicAccess(group.allowsPublic)}
            </span>
          )}
        </span>
        <span className="group-counts">
          <MemberCount rows={group.selfHosted} partial={selfPartial} />
          <MemberCount rows={group.hosted} partial={hostedPartial} hosted />
        </span>
        <Icon name={expanded ? 'chevron' : 'right'} />
      </RowLink>
      {expanded && (
        <GroupDetails
          group={group}
          org={org}
          id={id}
          selfPartial={selfPartial}
          hostedPartial={hostedPartial}
        />
      )}
    </section>
  );
}

export default function RunnerGroups({ snapshot, org, selected }) {
  const { groups, coverage, hasGroups } = snapshot;
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('');
  const search = query.trim().toLowerCase();
  const scoped = [...groups.values()].filter((group) => inOrganization(group, org));
  const visible = scoped
    .filter((group) => {
      if (scope && scope !== group.scope) return false;
      if (!search) return true;
      return [
        group.name,
        group.owner,
        ...group.organizations,
        ...group.selfHosted.map((r) => r.name),
        ...group.hosted.map((r) => r.name),
      ].some((value) => value?.toLowerCase().includes(search));
    })
    .sort(
      (a, b) =>
        a.scope.localeCompare(b.scope) ||
        Number(!!b.isDefault) - Number(!!a.isDefault) ||
        a.name.localeCompare(b.name) ||
        (a.owner ?? '').localeCompare(b.owner ?? '')
    );
  const unavailable = !hasGroups || (!scoped.length && (coverage?.groupsPartial ?? coverage?.partial));
  return (
    <>
      {selected != null && !scoped.some((g) => g.key === selected) && <MissingSelection org={org} groups />}
      {coverage?.enterpriseCount === 0 && (
        <div className="runner-note">
          <Icon name="info" size={16} />
          Showing groups visible to connected organizations. Unshared enterprise groups aren’t listed.
        </div>
      )}
      <article className="pane fleet-table runner-groups">
        <div className="ph">
          <h2>Runner groups</h2>
          {!unavailable && (
            <span className="tag K" aria-live="polite">
              {visible.length}
            </span>
          )}
          <div className="space" />
          <RunnerSearch query={query} setQuery={setQuery} label="Find group, org or runner" />
          <select
            className="ctrl"
            aria-label="Group scope"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">All scopes</option>
            <option value="enterprise">Enterprise</option>
            <option value="org">Organization</option>
          </select>
        </div>
        {visible.length ? (
          <>
            <div className="group-grid group-headers" aria-hidden="true">
              <span>Group</span>
              <span>Organizations</span>
              <span>Repository access</span>
              <span>Members</span>
            </div>
            {visible.map((group) => (
              <GroupRow key={group.key} group={group} org={org} expanded={selected === group.key} />
            ))}
          </>
        ) : (
          <p className="fleet-empty" role="status">
            {unavailable
              ? 'Runner group data unavailable.'
              : scoped.length
                ? 'No groups match your current filters.'
                : 'No runner groups found in this scope.'}
          </p>
        )}
      </article>
    </>
  );
}
