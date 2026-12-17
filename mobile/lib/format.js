// Distances are stored and sent in metres everywhere (backend user_stats
// included); convert only for display.
export function formatDistance(metres) {
  const m = Number(metres) || 0
  if (m < 1000) return `${Math.round(m)} m`
  return `${(m / 1000).toFixed(2)} km`
}
