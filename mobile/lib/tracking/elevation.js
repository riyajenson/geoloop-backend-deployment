import { Barometer } from 'expo-sensors'

const SEA_LEVEL_PA       = 101325  // standard atmosphere in Pa
const CALIBRATION_COUNT  = 5       // readings to average before baseline is set
const MIN_GAIN_DELTA_M   = 0.5     // suppress noise below this threshold
const DEBOUNCE_MS        = 2000    // minimum ms between emitted updates

let subscription         = null
let onElevationCallback  = null
let calibrationReadings  = []
let baseline             = null
let altitudeM            = 0
let gainM                = 0
let debounceTimer        = null

function pressureToAltitude(hPa) {
  return 44330 * (1 - Math.pow((hPa * 100) / SEA_LEVEL_PA, 0.1903))
}

function handleReading({ pressure }) {
  if (!pressure) return

  if (calibrationReadings.length < CALIBRATION_COUNT) {
    calibrationReadings.push(pressure)
    if (calibrationReadings.length === CALIBRATION_COUNT) {
      const avg = calibrationReadings.reduce((a, b) => a + b, 0) / CALIBRATION_COUNT
      baseline  = pressureToAltitude(avg)
      altitudeM = baseline
    }
    return
  }

  const newAltitude = pressureToAltitude(pressure)
  const delta       = newAltitude - altitudeM
  altitudeM         = newAltitude

  if (delta > MIN_GAIN_DELTA_M) {
    gainM += delta
  }

  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    onElevationCallback?.({ altitudeM, gainM })
  }, DEBOUNCE_MS)
}

export function startElevationTracking(onElevation) {
  onElevationCallback  = onElevation
  calibrationReadings  = []
  baseline             = null
  altitudeM            = 0
  gainM                = 0

  try {
    subscription = Barometer.addListener(handleReading)
  } catch (err) {
    console.warn('[elevation] Barometer unavailable:', err?.message)
  }
}

export function stopElevationTracking() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
  subscription?.remove()
  subscription        = null
  onElevationCallback = null
}

export function getElevationGain() {
  return gainM
}
