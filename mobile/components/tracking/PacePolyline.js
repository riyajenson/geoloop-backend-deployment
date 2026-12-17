import React from 'react';
import { Polyline } from 'react-native-maps';

// Pace thresholds in seconds per km
const FAST_PACE   = 270;   // < 4:30
const MED_PACE    = 360;   // 4:30 – 6:00
const SLOW_PACE   = 480;   // 6:00 – 8:00
// > 8:00 → very slow

function paceColor(secPerKm) {
  if (secPerKm < FAST_PACE)  return '#00C853';  // fast green
  if (secPerKm < MED_PACE)   return '#FFAB00';  // moderate amber
  if (secPerKm < SLOW_PACE)  return '#FF6D00';  // slow orange
  return '#D50000';                              // very slow red
}

export default function PacePolyline({ segments }) {
  if (!segments || segments.length === 0) return null;

  return segments.map((seg, i) => (
    <Polyline
      key={i}
      coordinates={seg.coords}
      strokeColor={paceColor(seg.pace)}
      strokeWidth={5}
      lineCap="round"
      lineJoin="round"
    />
  ));
}
