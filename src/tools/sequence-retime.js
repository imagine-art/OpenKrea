/** Allocate whole seconds proportionally within the editor's shot and render limits.
 * The input shots are never mutated. Ties are resolved in timeline order.
 */
export function fitDuration(durations, target) {
  const n = durations.length
  if (!n || !Number.isInteger(target) || target < n || target > Math.min(90, n * 10) ||
      durations.some(s => !Number.isInteger(s) || s < 1 || s > 10)) throw new RangeError('Choose a whole-second total within the available shot limits.')
  // Solve sum(clamp(s * scale, 1, 10)) = target before integer rounding.
  let low = 0, high = 10
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2
    const sum = durations.reduce((total, s) => total + Math.min(10, Math.max(1, s * mid)), 0)
    if (sum < target) low = mid
    else high = mid
  }
  const exact = durations.map(s => Math.min(10, Math.max(1, s * high)))
  const result = exact.map(s => Math.floor(s + 1e-10))
  const ranked = exact.map((s, i) => ({ i, fraction: s - result[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i)
  let left = target - result.reduce((sum, s) => sum + s, 0)
  for (const { i } of ranked) {
    if (left > 0 && result[i] < 10) { result[i]++; left-- }
  }
  if (left !== 0) throw new Error('Could not fit the requested duration.')
  return result
}
