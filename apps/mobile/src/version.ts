/** True when `current` is older than `minimum` (MAJOR.MINOR.PATCH). Unreadable input never blocks the app. */
export function isBelowVersion(current: string | null | undefined, minimum: string): boolean {
  const parse = (v: string) => (/^\d+(\.\d+){0,2}$/.test(v) ? v.split(".").map(Number) : null);
  const a = current ? parse(current) : null;
  const b = parse(minimum);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff < 0;
  }
  return false;
}
