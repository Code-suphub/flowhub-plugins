/** Display local time consistently across webviews. Input is Unix milliseconds. */
const clock = { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const;
const day = { month: "2-digit", day: "2-digit" } as const;
const formats = {
  day,
  minutes: clock,
  clock: { ...clock, second: "2-digit" },
  sample: { ...day, ...clock },
  precise: { ...day, ...clock, second: "2-digit" },
  full: { year: "numeric", ...day, ...clock, second: "2-digit" },
} as const;
type TimeStyle = keyof typeof formats;
const numbers = new Map<number, Intl.NumberFormat>();
export function formatNumber(value: number | undefined | null, digits: 0 | 1 | 2 = 1, fallback = "—") {
  if (value == null || !Number.isFinite(value)) return fallback;
  let formatter = numbers.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat("zh-CN", {maximumFractionDigits: digits});
    numbers.set(digits, formatter);
  }
  return formatter.format(value);
}

export function formatElapsed(ms: number) {
  return Number.isFinite(ms) ? (Math.max(0, ms) / 1000).toFixed(1) + " 秒" : "—";
}

const cache = new Map<TimeStyle, Intl.DateTimeFormat>();

export function formatTimestamp(at: number | undefined | null, style: TimeStyle = "clock", fallback = "—") {
  if (at == null || !Number.isFinite(at) || Math.abs(at) > 8.64e15) return fallback;
  let formatter = cache.get(style);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("zh-CN", formats[style]);
    cache.set(style, formatter);
  }
  return formatter.format(at);
}

/** Machine memory uses binary units. Docker reports image sizes in decimal units. */
export function formatBytes(bytes: number | null | undefined, scale: "memory" | "decimal", fallback = "—") {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return fallback;
  if (scale === "memory") {
    return bytes >= 1024 ** 3 ? formatGiB(bytes, "B", 2) + " GiB" : (bytes / 1024 ** 2).toFixed(0) + " MiB";
  }
  const units = ["B", "kB", "MB", "GB", "TB"];
  let unit = 0;
  while (unit < units.length - 1 && bytes >= 1000 ** (unit + 1)) unit++;
  return (bytes / 1000 ** unit).toFixed(unit ? 2 : 0) + " " + units[unit];
}

/** Values are already percentages. Per-process CPU can exceed 100% on multi-core machines. */
export function formatPercent(value: number | null | undefined, digits: 0 | 1 | 2 = 1, fallback = "—") {
  if (value == null || !Number.isFinite(value) || value < 0) return fallback;
  return value.toFixed(digits) + "%";
}

/** Return just the number so the caller can place a single GiB label after a ratio. */
export function formatGiB(value: number | null | undefined, source: "B" | "KiB", digits: 0 | 1 | 2 = 1) {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  return (value / (source === "KiB" ? 1024 ** 2 : 1024 ** 3)).toFixed(digits);
}

/** Decimal network throughput, input in KB/s. Never use for memory or binary quotas. */
export function formatRate(kilobytes: number | undefined | null) {
  if (kilobytes == null || !Number.isFinite(kilobytes) || kilobytes < 0) return "—";
  return kilobytes >= 1000 ? (kilobytes / 1000).toFixed(1) + " MB/s" : kilobytes.toFixed(1) + " KB/s";
}

export function formatUptime(seconds: number | undefined | null, style: "compact" | "detail" = "detail") {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  if (style === "compact" && seconds >= 86400) return (seconds / 86400).toFixed(1) + " 天";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  if (days) return days + " 天 " + hours + " 时";
  if (hours) return hours + " 时";
  return seconds < 60 ? Math.floor(seconds) + " 秒" : Math.floor(seconds / 60) + " 分";
}
