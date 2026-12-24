export const onTimeRisk = (r: number | null) => r === null ? '—' : `${Math.round(r * 100)}%`
export const label = (s: string) => s.replace('_', ' ')
