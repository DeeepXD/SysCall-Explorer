export interface Retained<T> {
  values: T[];
  evicted: number;
}

export function appendRetained<T>(
  existing: T[],
  incoming: T,
  limit: number,
): Retained<T> {
  if (limit <= 0) return { values: [], evicted: existing.length + 1 };
  if (existing.length < limit)
    return { values: [...existing, incoming], evicted: 0 };
  return {
    values: [...existing.slice(existing.length - limit + 1), incoming],
    evicted: existing.length - limit + 1,
  };
}
