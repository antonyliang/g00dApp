export function mean(arr: number[]): number {
  if (!arr.length) return 0
  let s = 0
  let n = 0
  for (const v of arr) if (Number.isFinite(v)) { s += v; n++ }
  return n ? s / n : 0
}

export function median(arr: number[]): number {
  const a = arr.filter(Number.isFinite).sort((a, b) => a - b)
  const n = a.length
  if (!n) return 0
  const mid = Math.floor(n / 2)
  return n % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2
}

export function stddev(arr: number[]): number {
  const a = arr.filter(Number.isFinite)
  const m = mean(a)
  if (!a.length) return 0
  let s2 = 0
  for (const v of a) s2 += (v - m) * (v - m)
  return Math.sqrt(s2 / a.length)
}

export function percentile(arr: number[], p: number): number {
  const a = arr.filter(Number.isFinite).sort((x, y) => x - y)
  if (!a.length) return 0
  const idx = (a.length - 1) * p
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return a[lo]
  const w = idx - lo
  return a[lo] * (1 - w) + a[hi] * w
}

export function linreg(xs: number[], ys: number[]): { a: number; b: number; r2: number } {
  const n = Math.min(xs.length, ys.length)
  if (n < 2) return { a: 0, b: 0, r2: 0 }
  let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0
  for (let i = 0; i < n; i++) {
    const x = xs[i], y = ys[i]
    sumX += x; sumY += y; sumXX += x * x; sumXY += x * y
  }
  const denom = n * sumXX - sumX * sumX
  const b = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0
  const a = (sumY - b * sumX) / n
  const yhat = xs.map(x => a + b * x)
  const ymean = sumY / n
  let ssRes = 0, ssTot = 0
  for (let i = 0; i < n; i++) { ssRes += (ys[i] - yhat[i]) ** 2; ssTot += (ys[i] - ymean) ** 2 }
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0
  return { a, b, r2 }
}
