import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

function formatDistance(m) {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2)} km`;
}

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatPace(secPerKm) {
  if (!secPerKm || secPerKm <= 0 || secPerKm > 1200) return '—';
  const m = Math.floor(secPerKm / 60);
  const s = secPerKm % 60;
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

function formatElevation(m) {
  return `↑ ${Math.round(m)} m`;
}

export default function StatsHUD({ distanceM, durationSeconds, paceSecondsPerKm, elevationGainM, isPaused }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: 'rgba(15,17,28,0.82)' }]}>
      {isPaused && (
        <View style={[styles.pausedBadge, { backgroundColor: colors.warning }]}>
          <Text style={styles.pausedText}>PAUSED</Text>
        </View>
      )}

      <View style={styles.row}>
        <View style={styles.stat}>
          <Text style={styles.value}>{formatDistance(distanceM)}</Text>
          <Text style={styles.label}>DISTANCE</Text>
        </View>
        <View style={[styles.divider, { backgroundColor: 'rgba(255,255,255,0.15)' }]} />
        <View style={styles.stat}>
          <Text style={styles.value}>{formatDuration(durationSeconds)}</Text>
          <Text style={styles.label}>TIME</Text>
        </View>
      </View>

      <View style={[styles.separator, { backgroundColor: 'rgba(255,255,255,0.10)' }]} />

      <View style={styles.row}>
        <View style={styles.stat}>
          <Text style={styles.value}>{formatPace(paceSecondsPerKm)}</Text>
          <Text style={styles.label}>PACE</Text>
        </View>
        <View style={[styles.divider, { backgroundColor: 'rgba(255,255,255,0.15)' }]} />
        <View style={styles.stat}>
          <Text style={styles.value}>{formatElevation(elevationGainM)}</Text>
          <Text style={styles.label}>ELEVATION</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 18,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: 16,
    paddingVertical: 14,
    overflow: 'hidden',
  },
  pausedBadge: {
    alignSelf: 'center',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 3,
    marginBottom: 10,
  },
  pausedText: {
    color: '#1a0a12',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  value: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  label: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 36,
  },
  separator: {
    height: 1,
    marginVertical: 10,
  },
});
