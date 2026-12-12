export function usageLevel(value?: number | null) {
  if (value == null || !Number.isFinite(value)) return 'missing';
  return value >= 95 ? 'critical' : value >= 80 ? 'warning' : 'normal';
}
