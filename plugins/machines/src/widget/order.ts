export const gauges = ['cpu', 'memory', 'disk'] as const;
export const details = ['traffic', 'load', 'rx', 'tx', 'uptime', 'expiry'] as const;
export type GaugeKey = typeof gauges[number];
export type DetailKey = typeof details[number];
export type OrderedKey = GaugeKey | DetailKey;
export type MetricKey = Exclude<OrderedKey, 'expiry'>;

// Old configurations store selection order, which was never the display order.
export function orderedKeys<T extends OrderedKey>(keys: readonly T[], order?: readonly string[]): T[] {
  const known = new Set<string>(keys);
  const custom = Array.isArray(order) ? order.filter((key): key is T => known.has(key)) : [];
  return [...new Set([...custom, ...keys])];
}

export function displayOrder(order?: readonly string[]): OrderedKey[] {
  return [...orderedKeys(gauges, order), ...orderedKeys(details, order)];
}

export function moveMetric(order: readonly OrderedKey[], from: OrderedKey, to: OrderedKey): OrderedKey[] {
  const next = [...order];
  const start = next.indexOf(from), end = next.indexOf(to);
  if (start < 0 || end < 0 || (start < gauges.length) !== (end < gauges.length)) return next;
  next.splice(start, 1);
  next.splice(end, 0, from);
  return next;
}
