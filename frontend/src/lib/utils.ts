import type { ScenarioRecord } from '../types/ipc';
import { MISSING_STR } from './constants';

// Normalizes a scenario name into a stable key for matching across sources.
// The Kovaak's benchmark API name (e.g. "ADAD Trance") and the name parsed from
// local stat filenames (e.g. "✦ ADAD Trance") can differ by a leading
// decorative symbol, casing, or surrounding whitespace. Strip leading non
// letter/number characters, collapse whitespace, and lowercase so these line up.
export function normalizeScenarioKey(name: string): string {
  return String(name ?? '')
    .normalize('NFC')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

// Looks up a play count in a map whose keys are normalizeScenarioKey()'d (as
// built by normalizePlayCounts). Normalizes the query name so callers
// can pass a raw benchmark API name without re-implementing the key contract.
export function playCountFor(playCountMap: Map<string, number>, name: string): number {
  return playCountMap.get(normalizeScenarioKey(name)) ?? 0
}

// Rekeys raw play counts — which come from local stat filenames, whose scenario
// names can differ from the benchmark API names by a decorative prefix or casing
// — so playCountFor() can find them. Names that normalize to the same key are
// summed rather than one shadowing the other.
//
// Takes entries rather than an object so a Map (which is already iterable as
// entries) can be passed straight in.
export function normalizePlayCounts(raw: Iterable<[string, number]>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const [name, count] of raw ?? []) {
    const key = normalizeScenarioKey(name)
    counts.set(key, (counts.get(key) ?? 0) + count)
  }
  return counts
}

export function getScenarioName(it: ScenarioRecord | { fileName?: string; stats?: Record<string, any> }): string {
  const stats = (it as any).stats as Record<string, any> | undefined
  const direct = stats?.['Scenario']
  if (typeof direct === 'string' && direct.trim().length > 0) return direct
  const fn = (it as any).fileName as string | undefined
  if (typeof fn === 'string' && fn.includes(' - ')) return fn.split(' - ')[0]
  return String(direct ?? fn ?? '')
}

// Safe accessor for the "Date Played" field, accepting both spaced and unspaced variants
export function getDatePlayed(stats: Record<string, any> | undefined): string {
  if (!stats) return ''
  return String(stats['Date Played'] ?? stats['DatePlayed'] ?? '')
}

// Human-friendly duration like "1h 2m 3s" for session totals
export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(Number(ms) / 1000))
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const parts: string[] = []
  if (h) parts.push(`${h}h`)
  if (m) parts.push(`${m}m`)
  if (!h && (s || parts.length === 0)) parts.push(`${s}s`)
  return parts.join(' ')
}

// Formats a YYYY-MM-DD calendar date. UTC is used on both sides so the viewer's
// timezone cannot move it to a neighbouring day.
export function formatDate(date: string, options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

export function pluralize(count: number, noun: string): string {
  return `${formatNumber(count)} ${noun}${count === 1 ? '' : 's'}`
}

// Short relative time like "1 hr ago", "2 d ago", or "now".
export function formatRelativeAgoShort(input: string | number | Date | undefined, maxMonths = 12): string {
  return relativeAgoShort(input, Date.now(), maxMonths)
}

export function relativeAgoShort(input: string | number | Date | undefined, now: number, maxMonths = 12): string {
  if (input == null) return ''
  let ts: number
  if (typeof input === 'number') ts = input
  else if (input instanceof Date) ts = input.getTime()
  else {
    ts = Number.isFinite(Number(input)) ? Number(input) : Date.parse(String(input))
  }
  if (!Number.isFinite(ts)) return String(input)

  const diff = now - ts
  if (diff < 0) return 'just now'
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return 'now'
  const minutes = Math.floor(sec / 60)
  if (minutes < 60) return minutes === 1 ? '1 min ago' : `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 hr ago' : `${hours} hr ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return days === 1 ? '1 d ago' : `${days} d ago`
  if (days < 30) {
    const weeks = Math.max(1, Math.floor(days / 7))
    return weeks === 1 ? '1 wk ago' : `${weeks} wk ago`
  }
  const months = Math.max(1, Math.floor(days / 30))
  const m = Math.min(months, Math.max(1, Math.floor(maxMonths)))
  return m === 1 ? '1 mo ago' : `${m} mo ago`
}

// Generic numeric formatter used across the UI. Trims trailing zeros for
// readability (e.g., 1.00 -> 1, 1.50 -> 1.5).
export function formatNumber(v: any, decimals = 2, trimTrailingZeros = true): string {
  if (v == null || v === '') return MISSING_STR
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return MISSING_STR

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: trimTrailingZeros ? 0 : decimals,
    maximumFractionDigits: decimals,
    useGrouping: true
  }).format(n)
}

/** Formats a fraction (0..1) as a percentage: 0.834 -> "83.4%". */
export function formatFraction(fraction: number, decimals = 1): string {
  return formatPercent(fraction * 100, decimals)
}

/** Formats a value already in percent (0..100): 83.4 -> "83.4%". Keeps trailing zeros. */
export function formatPercent(percent: number, decimals = 1): string {
  return Number.isFinite(percent) ? `${formatNumber(percent, decimals, false)}%` : MISSING_STR
}

export function formatSeconds(v: any, decimals = 2): string {
  const n = typeof v === 'number' ? v : Number(v)
  if (!isFinite(n)) return MISSING_STR
  return n.toFixed(decimals) + 's'
}

export function getHighScores(scenarios: ScenarioRecord[]): Map<string, number> {
  const best = new Map<string, number>()
  for (const s of scenarios) {
    const name = getScenarioName(s)
    const score = Number(s.stats['Score'] ?? 0)
    if (!best.has(name) || best.get(name)! < score) {
      best.set(name, score)
    }
  }
  return best
}

export function getBestRuns(scenarios: ScenarioRecord[]): ScenarioRecord[] {
  const best = new Map<string, ScenarioRecord>()
  for (const s of scenarios) {
    const name = getScenarioName(s)
    const score = Number(s.stats['Score'] ?? 0)
    if (!best.has(name) || Number(best.get(name)!.stats['Score'] ?? 0) < score) {
      best.set(name, s)
    }
  }
  return Array.from(best.values())
}

// Helper for formatting tooltip values based on a label hint. This centralizes
// the logic and keeps chart code simpler. Accuracy is expected in percent (0..100).
export function formatUiValueForLabel(value: any, label?: string, decimals?: number): string {
  const n = typeof value === 'number' ? value : Number(value)
  if (!isFinite(n)) return MISSING_STR
  const l = String(label ?? '')
  if (l.includes('Accuracy') || l.includes('Acc')) return formatPercent(n, decimals ?? 1)
  if (l.includes('TTK')) return formatSeconds(n, decimals ?? 2)
  if (l.includes('Score')) return formatNumber(n, decimals ?? 0)
  return formatNumber(n, decimals ?? 2)
}

// Extract a numeric value from Chart.js tooltip/context objects in a safe way.
// The `ctx` param is the item provided to tooltip callbacks; this helper
// understands the typical `parsed` and `raw` forms produced by Chart.js,
// and returns undefined when the value is not a finite number.
export function extractChartValue(ctx: any): number | undefined {
  if (!ctx) return undefined
  let val: any = undefined
  if (ctx.parsed != null) {
    val = (typeof ctx.parsed === 'object' && ctx.parsed !== null) ? (ctx.parsed.y ?? ctx.parsed) : ctx.parsed
  }
  if ((val == null || val === '') && ctx.raw != null) {
    val = (typeof ctx.raw === 'object' && ctx.raw !== null) ? (ctx.raw.y ?? ctx.raw) : ctx.raw
  }
  if (val == null) return undefined
  const n = typeof val === 'number' ? val : Number(val)
  return Number.isFinite(n) ? n : undefined
}

// Format seconds for mm:ss with optional fractional seconds (e.g., 3.45 -> "0:03.45")
export function formatMmSs(totalSeconds: any, decimals = 0): string {
  const n = typeof totalSeconds === 'number' ? totalSeconds : Number(totalSeconds)
  if (!isFinite(n)) return MISSING_STR
  const precision = Math.max(0, Math.min(10, Math.trunc(decimals)))
  const factor = 10 ** precision
  const total = Math.round(Math.max(0, n) * factor) / factor
  const m = Math.floor(total / 60)
  const s = total - m * 60
  const sStr = s.toFixed(precision)
  // pad integer part of seconds to 2 chars
  const [intPart, frac] = sStr.split('.')
  const intPadded = intPart.padStart(2, '0')
  return frac ? `${m}:${intPadded}.${frac}` : `${m}:${intPadded}`
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n))
}
