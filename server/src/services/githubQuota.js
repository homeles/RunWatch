// Only the REST core budget is comparable across requests. GitHub has separate
// counters for GraphQL, search and other resources. App JWT calls are not
// installation calls, even when an installation client performs them.
const number = (value) => (value == null || value === '' ? NaN : Number(value));
export function coreReading(response, now = Date.now()) {
  const headers = response?.headers || {};
  const body = response?.data?.resources?.core;
  const header = (name) =>
    headers['x-ratelimit-resource'] === 'core' ? headers[`x-ratelimit-${name}`] : undefined;
  const limit = number(header('limit') ?? body?.limit);
  const remaining = number(header('remaining') ?? body?.remaining);
  const resetAt = number(header('reset') ?? body?.reset) * 1000;
  if (
    ![limit, remaining, resetAt].every(Number.isSafeInteger) ||
    limit <= 0 ||
    remaining < 0 ||
    remaining > limit ||
    resetAt <= now
  )
    return null;
  const used = number(header('used') ?? body?.used);
  return {
    limit,
    remaining,
    used: Number.isSafeInteger(used) && used >= 0 ? used : limit - remaining,
    resetAt,
    checkedAt: now,
  };
}

const TTL = 60_000;
export function quotaTracker({ now = Date.now, publish = () => {} } = {}) {
  const samples = new Map();
  const changes = new Map();
  let flush,
    pending,
    directory = null,
    expires = 0;
  const failedAt = new Map();

  function observe(id, response) {
    id = Number(id);
    const value = coreReading(response, now());
    if (!value || !Number.isSafeInteger(id)) return;
    const previous = samples.get(id);
    // Concurrent requests can finish out of order. Don't increase the counter
    // within one reset window, or let old responses replace a newer window.
    if (
      previous &&
      (previous.resetAt > value.resetAt ||
        (previous.resetAt === value.resetAt && previous.remaining < value.remaining))
    )
      return;
    samples.set(id, value);
    failedAt.delete(id);
    changes.set(id, { id, ...value });
    if (!flush)
      flush = setTimeout(() => {
        flush = null;
        const batch = [...changes.values()];
        changes.clear();
        if (batch.length) publish(batch);
      }, 1000).unref();
  }

  async function read(createClient) {
    if (!directory || expires <= now()) {
      const { installations } = await createClient();
      directory = installations.map(({ id, account }) => ({ id: Number(id), login: account.login }));
      expires = now() + TTL;
      const ids = new Set(directory.map((d) => d.id));
      for (const map of [samples, changes, failedAt])
        for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
    }
    // Share one cold read across dashboard clients. Limit concurrent calls,
    // and don't ask /rate_limit when normal App traffic already supplied a value.
    const stale = directory.filter(({ id }) => {
      const sample = samples.get(id);
      return (
        (!sample || sample.resetAt <= now() || sample.checkedAt + TTL <= now()) &&
        (!failedAt.has(id) || failedAt.get(id) + TTL <= now())
      );
    });
    const worker = async () => {
      while (stale.length) {
        const { id } = stale.shift();
        try {
          const { app } = await createClient(id);
          const response = await app.rest.rateLimit.get({ request: { signal: AbortSignal.timeout(8000) } });
          observe(id, response);
          if (!coreReading(response, now())) failedAt.set(id, now());
        } catch {
          failedAt.set(id, now());
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, stale.length) }, worker));
    return directory.map(({ id, login }) => {
      const sample = samples.get(id);
      return sample && sample.resetAt > now()
        ? { id, login, ...sample, stale: failedAt.has(id) }
        : { id, login, unavailable: true };
    });
  }
  return {
    observe,
    snapshot(createClient) {
      if (!pending)
        pending = read(createClient).finally(() => {
          pending = null;
        });
      return pending;
    },
  };
}
export const githubQuota = quotaTracker({ publish: (rows) => global.io?.emit('githubQuota', rows) });

export function trackInstallation(client, id, tracker = githubQuota) {
  function capture(response, options) {
    const path = options.url.replace(/^https:\/\/api\.github\.com/, '');
    if (/^\/(?:orgs|repos|installation)\//.test(path)) tracker.observe(id, response);
  }
  client.hook.after('request', capture);
  client.hook.error('request', (error, options) => {
    if (error.response) capture(error.response, options);
    throw error;
  });
}
