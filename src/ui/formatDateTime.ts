export function formatDate(ts: number | string | Date, _opts?: unknown): string {
  return new Date(ts).toLocaleDateString();
}
export function formatDateTime(ts: number | string | Date, _opts?: unknown): string {
  return new Date(ts).toLocaleString();
}
export function formatRelativeTime(ts: number | string | Date, unit?: string): string {
  if (unit) {
    const n = Math.abs(Number(ts));
    return n === 0 ? 'just now' : `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  }
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
