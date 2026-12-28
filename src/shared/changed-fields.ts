// Compare with this tab's last values, even when a field goes back to its default.
export function mergeChangedFields<T extends object>(saved: T, previous: T, current: T): T {
  const merged = { ...saved };
  for (const key of Object.keys(current) as (keyof T)[]) {
    if (previous[key] !== current[key]) merged[key] = current[key];
  }
  for (const key of Object.keys(previous) as (keyof T)[]) {
    if (!Object.hasOwn(current, key)) delete merged[key];
  }
  return merged;
}
