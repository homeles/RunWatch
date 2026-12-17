import { readFile } from 'node:fs/promises';
import { Octokit } from '@octokit/rest';
import { getGitHubClient } from '../utils/githubAuth.js';
import { buildInventory } from './runnerInventory.js';

// Do not match an inherited group across unrelated enterprise tenants by name.
// GitHub returns *local* group IDs and no enterprise slug in the org response.
export function enterpriseMap(raw = '') {
  const map = new Map();
  if (!raw) return map;
  const valid = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/i.test(value);
  const mapping = JSON.parse(raw);
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping))
    throw new Error('Invalid enterprise map');
  for (const [slug, orgs] of Object.entries(mapping)) {
    if (!valid(slug) || !Array.isArray(orgs)) throw new Error('Invalid enterprise or organization list');
    for (const org of orgs) {
      if (!valid(org) || map.has(org.toLowerCase())) throw new Error('Invalid or repeated organization');
      map.set(org.toLowerCase(), slug.toLowerCase());
    }
  }
  return map;
}

// One shared limiter across installations and endpoint types. Only read explicit
// GitHub routes; never follow a URL returned in a runner/group payload.
function requestQueue(limit) {
  const pending = [];
  let active = 0;
  return async (client, route, params) => {
    if (active >= limit) await new Promise((resolve) => pending.push(resolve));
    else active++;
    try {
      return await client.request(`GET ${route}`, {
        ...params,
        request: { signal: AbortSignal.timeout(12000) },
      });
    } finally {
      const next = pending.shift();
      if (next) next();
      else active--;
    }
  };
}

// Retain retrieved pages on a later failure, but never report inaccessible data
// as an empty list. Bound huge ACLs and the repo-by-repo fallback separately.
async function list(request, client, route, params, field, limit = 10000) {
  const items = [];
  let total = null;
  for (let page = 1; ; page++) {
    try {
      const { data, headers } = await request(client, route, { ...params, page, per_page: 100 });
      const rows = data[field];
      if (!Array.isArray(rows)) throw new Error('Unexpected GitHub list response');
      if (Number.isInteger(data.total_count)) total = data.total_count;
      items.push(...rows);
      const more = total != null ? items.length < total : /rel="next"/.test(headers?.link || '');
      if (!more || !rows.length || items.length >= limit) {
        return { items, total: total ?? (more ? null : items.length), partial: more, readable: true };
      }
    } catch {
      return { items, total, partial: true, readable: page > 1 };
    }
  }
}

async function readGroup(request, client, org, group) {
  const params = { org, runner_group_id: group.id };
  const path = '/orgs/{org}/actions/runner-groups/{runner_group_id}';
  const [self, hosted, repos] = await Promise.all([
    list(request, client, `${path}/runners`, params, 'runners'),
    list(request, client, `${path}/hosted-runners`, params, 'runners'),
    group.visibility === 'selected'
      ? list(request, client, `${path}/repositories`, params, 'repositories', 1000)
      : null,
  ]);
  return { group, self, hosted, repos };
}

async function installationSnapshot(request, installation, createClient) {
  const org = installation.account.login;
  const isOrg = installation.account.type === 'Organization';
  const { app: client } = await createClient(installation.id);
  const read = (path, field) => list(request, client, path, { org }, field);
  const [groups, direct, repos] = await Promise.all([
    isOrg ? read('/orgs/{org}/actions/runner-groups', 'runner_groups') : null,
    isOrg ? read('/orgs/{org}/actions/runners', 'runners') : null,
    // Each repo requires another API call. Never fan out to a whole enterprise.
    list(request, client, '/installation/repositories', {}, 'repositories', 100),
  ]);
  const views = await Promise.all(
    (groups?.items ?? []).map((group) => readGroup(request, client, org, group))
  );
  const byRepo = await Promise.all(
    repos.items.map(async (repo) => {
      const owner = repo.owner.login;
      const result = await list(
        request,
        client,
        '/repos/{owner}/{repo}/actions/runners',
        { owner, repo: repo.name },
        'runners'
      );
      return { owner, name: repo.name, ...result };
    })
  );
  return { org, isOrg, groups, direct, views, repos, byRepo };
}

// The enterprise REST endpoints have a different credential boundary from the
// organization App. Optional, read-only, and deliberately isolated from App clients.
async function enterpriseSnapshot(request, client, enterprise) {
  const path = '/enterprises/{enterprise}/actions';
  const [groups, hosted] = await Promise.all([
    list(request, client, `${path}/runner-groups`, { enterprise }, 'runner_groups'),
    list(request, client, `${path}/hosted-runners`, { enterprise }, 'runners'),
  ]);
  const views = await Promise.all(
    groups.items.map(async (group) => {
      const params = { enterprise, runner_group_id: group.id };
      const root = `${path}/runner-groups/{runner_group_id}`;
      const [self, orgs] = await Promise.all([
        list(request, client, `${root}/runners`, params, 'runners'),
        group.visibility === 'selected'
          ? list(request, client, `${root}/organizations`, params, 'organizations')
          : null,
      ]);
      return {
        group,
        self,
        orgs,
        hosted: { ...hosted, items: hosted.items.filter((runner) => runner.runner_group_id === group.id) },
      };
    })
  );
  return { enterprise, groups, views };
}

export async function discoverFleet({
  createClient = getGitHubClient,
  env = process.env,
  catalogClient,
} = {}) {
  const { installations } = await createClient();
  const warnings = new Set();
  let mapping;
  try {
    mapping = enterpriseMap(env.RUNWATCH_RUNNER_ENTERPRISES);
  } catch {
    warnings.add(
      'Invalid RUNWATCH_RUNNER_ENTERPRISES. Inherited groups are shown separately per organization.'
    );
    mapping = new Map();
  }
  const request = requestQueue(8);
  const targets = installations.filter(
    (i) => i.account?.login && ['Organization', 'User'].includes(i.account.type)
  );
  const snapshots = await Promise.all(
    targets.map(async (installation) => {
      try {
        return await installationSnapshot(request, installation, createClient);
      } catch {
        warnings.add(`${installation.account.login}: could not open the GitHub App installation.`);
        return null;
      }
    })
  );
  const catalogs = [];
  if (env.RUNWATCH_ENTERPRISE_TOKEN_FILE && mapping.size) {
    try {
      let client = catalogClient;
      if (!client) {
        const token = (await readFile(env.RUNWATCH_ENTERPRISE_TOKEN_FILE, 'utf8')).trim();
        if (!token) throw new Error('Missing catalog token');
        client = new Octokit({ auth: token });
      }
      for (const slug of new Set(mapping.values()))
        catalogs.push(await enterpriseSnapshot(request, client, slug));
    } catch {
      warnings.add('Enterprise catalog unavailable. Showing organization visibility only.');
    }
  }
  return buildInventory(snapshots.filter(Boolean), catalogs, mapping, warnings);
}
