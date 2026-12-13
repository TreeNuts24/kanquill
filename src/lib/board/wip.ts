export function isOverWip(count: number, limit: number | null): boolean {
  if (limit === null) return false;
  return count > limit;
}
