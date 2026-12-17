import { githubRepoUrl } from '../../common/utils/runs';

export function organizationAccess(group) {
  const n = group.organizations.length;
  if (group.scope === 'org') return '';
  if (group.accessMode === 'observed') {
    return n
      ? `Visible in ${n} connected organization${n === 1 ? '' : 's'}`
      : 'Organization visibility unavailable';
  }
  if (group.scope !== 'enterprise') return '';
  if (group.accessMode === 'all') return 'All organizations';
  if (group.accessMode !== 'selected') return 'Organization access unavailable';
  if (group.accessPartial) return 'Selected organizations · Partial access data';
  return n ? `${n} selected organization${n === 1 ? '' : 's'}` : 'No organizations selected';
}

export function repositoryAccess({ visibility, repositories, repositoryCount: total, repositoriesPartial }) {
  if (visibility === 'all') return 'All eligible repositories';
  if (visibility === 'private') return 'Private repositories';
  if (visibility !== 'selected') return 'Repository policy unavailable';
  if (total === 0 || (!repositoriesPartial && total == null && repositories?.length === 0)) {
    return 'No repositories selected';
  }
  if (!repositories?.length) {
    return total ? `${total} selected · List unavailable` : 'Selected repositories · List unavailable';
  }
  if (total > repositories.length) return `Showing ${repositories.length} of ${total} selected repositories`;
  if (repositoriesPartial) return 'Selected repositories · Partial list';
  return `${repositories.length} selected ${repositories.length === 1 ? 'repository' : 'repositories'}`;
}

// Identical per-org counts do not mean the same repositories were selected.
export function repositorySummary(access) {
  const [first] = access;
  if (access.some((policy) => policy.visibility !== first.visibility)) return 'Varies by organization';
  if (access.length > 1 && first.visibility === 'selected') return 'Selected per organization';
  return repositoryAccess(first ?? {});
}

export function publicAccess(value) {
  if (value == null) return 'Public repository policy unavailable';
  return value ? 'Public repositories allowed' : 'Public repositories excluded';
}

export function workflowAccess({ workflowRestricted, workflows }) {
  if (workflowRestricted == null) return 'Workflow policy unavailable';
  if (!workflowRestricted) return 'No workflow restriction';
  if (!workflows) return 'Selected workflows · List unavailable';
  return workflows.length ? 'Selected workflows' : 'No workflows selected';
}

// Only build GitHub links for recognized full names and workflow paths; otherwise show the original text.
export function policyUrl(value, workflow) {
  const [owner, repo, ...path] = value.split('/');
  if (!/^[\w-]+$/.test(owner) || !repo || !/^[\w.-]+$/.test(repo) || /^\.+$/.test(repo)) return null;
  const base = githubRepoUrl(`${owner}/${repo}`);
  if (!workflow) return path.length ? null : base;
  const match = /^\.github\/workflows\/([\w.-]+\.ya?ml)(?:@([\w./-]+))?$/.exec(path.join('/'));
  if (!match) return null;
  const [, file, ref] = match;
  if (!ref) return `${base}/actions/workflows/${file}`;
  const branch = ref.replace(/^refs\/(heads|tags)\//, '');
  if (branch.split('/').some((part) => !part || part === '.' || part === '..')) return null;
  return `${base}/blob/${branch}/.github/workflows/${file}`;
}
