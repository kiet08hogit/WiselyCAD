export function dimensionCommit(raw: string, value: number, signed = false): number | null {
  const next = Number(raw)
  if (!Number.isFinite(next) || (!signed && next <= 0)) return null
  if (raw.trim() === value.toFixed(2) || next === value) return null
  return next
}
