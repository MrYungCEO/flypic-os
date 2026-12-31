/**
 * Configured-first ordering for model pickers (client-safe, pure).
 *
 * Models whose provider key the user has configured ("ready") come first,
 * setup-needed ones after. Within each group the incoming order is kept, so a
 * list already sorted by default/name stays sorted that way.
 */
export function sortReadyFirst<T>(models: readonly T[], isReady: (model: T) => boolean): T[] {
  const ready: T[] = [];
  const rest: T[] = [];
  for (const m of models) (isReady(m) ? ready : rest).push(m);
  return [...ready, ...rest];
}
