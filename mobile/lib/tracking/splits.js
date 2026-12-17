const KM_IN_METRES = 1000

let onSplitCallback       = null
let splits                = []
let cumulativeDistanceM   = 0
let cumulativeElevationM  = 0
let nextKmThreshold       = KM_IN_METRES  // fires at 1 km, 2 km, …
let splitStartTimeMs      = 0
let splitStartElevationM  = 0

export function startSplitTracking(onSplit) {
  onSplitCallback      = onSplit
  splits               = []
  cumulativeDistanceM  = 0
  cumulativeElevationM = 0
  nextKmThreshold      = KM_IN_METRES
  splitStartTimeMs     = Date.now()
  splitStartElevationM = 0
}

export function recordPoint(distanceDelta, elevationDelta = 0) {
  cumulativeDistanceM  += distanceDelta
  if (elevationDelta > 0) cumulativeElevationM += elevationDelta

  while (cumulativeDistanceM >= nextKmThreshold) {
    const now             = Date.now()
    const splitSeconds    = Math.round((now - splitStartTimeMs) / 1000)
    const elevationGain   = Math.round((cumulativeElevationM - splitStartElevationM) * 10) / 10
    const km              = nextKmThreshold / KM_IN_METRES

    const split = {
      km,
      splitSeconds,
      splitPaceSecondsPerKm: splitSeconds,  // 1 km split → pace = elapsed time
      elevationGainMetres: elevationGain,
    }

    splits.push(split)
    onSplitCallback?.(split)

    nextKmThreshold      += KM_IN_METRES
    splitStartTimeMs      = now
    splitStartElevationM  = cumulativeElevationM
  }
}

export function stopSplitTracking() {
  onSplitCallback = null
}

export function getSplits() {
  return splits.slice()
}
