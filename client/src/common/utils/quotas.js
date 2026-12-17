const formatter = new Intl.NumberFormat('en-US');
export const formatCount = (n) => formatter.format(n);
export const quotaTone = (row) =>
  row.remaining / row.limit <= 0.1 ? 'F' : row.remaining / row.limit <= 0.25 ? 'Q' : 'R';
export function resetLabel(at, now) {
  const minutes = Math.ceil((at - now) / 60000);
  if (minutes <= 0) return 'soon';
  if (minutes < 60) return `in ${minutes}m`;
  return `in ${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
}
// The snapshot owns the installation list. Events may be concurrent with a read
// and only carry counters, so merge by installation ID, never by row position.
export function updateQuotas(rows, updates, snapshot = false) {
  if (!Array.isArray(updates)) return rows;
  const current = new Map((rows || []).map((row) => [row.id, row]));
  const incoming = new Map(updates.map((row) => [row.id, row]));
  if (!rows && !snapshot) return rows;
  return (snapshot ? updates : rows).map(({ id }) => {
    const old = current.get(id),
      next = incoming.get(id);
    if (!next) return old;
    if (!old) return next;
    if (next.unavailable) return next;
    if (
      old.checkedAt > next.checkedAt ||
      old.resetAt > next.resetAt ||
      (old.resetAt === next.resetAt && old.remaining < next.remaining)
    )
      return old;
    return { ...next, login: next.login ?? old.login };
  });
}
export function quotaSummary(rows, org, now) {
  const scope = org ? (rows || []).filter((r) => r.login.toLowerCase() === org.toLowerCase()) : rows || [];
  const valid = scope.filter((r) => !r.unavailable && r.limit > 0 && r.resetAt > now);
  valid.sort((a, b) => a.remaining / a.limit - b.remaining / b.limit || a.login.localeCompare(b.login));
  return {
    selected: valid[0],
    partial: scope.some((r) => r.stale) || scope.length !== valid.length,
    multiple: scope.length > 1,
  };
}
