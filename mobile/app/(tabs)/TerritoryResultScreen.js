import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Polyline, PROVIDER_GOOGLE } from 'react-native-maps';

import { useTheme } from '../../context/ThemeContext';
import { lastSessionResult } from '../../lib/tracking/trackingSession';

// ── Formatters ────────────────────────────────────────────────────────────────

function formatDistance(m) {
  const v = parseFloat(m) || 0;
  if (v < 1000) return `${Math.round(v)} m`;
  return `${(v / 1000).toFixed(2)} km`;
}

function formatDuration(totalSeconds) {
  const s = parseInt(totalSeconds, 10) || 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function formatPace(secPerKm) {
  if (!secPerKm || secPerKm <= 0 || secPerKm > 1200) return '—';
  const m = Math.floor(secPerKm / 60);
  const s = secPerKm % 60;
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatTile({ label, value, accent, colors }) {
  return (
    <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.statTileValue, { color: accent ? colors.accent : colors.textPrimary }]}>
        {value}
      </Text>
      <Text style={[styles.statTileLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

function SplitRow({ split, avgPaceSecondsPerKm, colors }) {
  const faster = split.splitPaceSecondsPerKm < avgPaceSecondsPerKm;
  const slower = split.splitPaceSecondsPerKm > avgPaceSecondsPerKm;
  const paceColor = faster ? colors.success : slower ? colors.danger : colors.textPrimary;

  const m   = Math.floor(split.splitPaceSecondsPerKm / 60);
  const sec = split.splitPaceSecondsPerKm % 60;
  const paceStr = `${m}:${String(sec).padStart(2, '0')}`;

  return (
    <View style={[styles.splitRow, { borderBottomColor: colors.border }]}>
      <Text style={[styles.splitKm, { color: colors.textMuted }]}>KM {split.km}</Text>
      <Text style={[styles.splitPace, { color: paceColor }]}>{paceStr}</Text>
      {split.elevationGainMetres > 0 ? (
        <Text style={[styles.splitElev, { color: colors.textMuted }]}>
          ↑ {split.elevationGainMetres} m
        </Text>
      ) : (
        <Text style={[styles.splitElev, { color: 'transparent' }]}>—</Text>
      )}
    </View>
  );
}

// ── Screen ────────────────────────────────────────────────────────────────────

export default function TerritoryResultScreen() {
  const router     = useRouter();
  const { colors } = useTheme();
  const params     = useLocalSearchParams();
  const mapRef     = useRef(null);

  // Prefer lastSessionResult; fall back to string params for resilience
  const session = lastSessionResult ?? {
    distanceMetres:      parseFloat(params.distanceMetres)   || 0,
    durationSeconds:     parseInt(params.durationSeconds, 10) || 0,
    elevationGainMetres: 0,
    avgPaceSecondsPerKm: 0,
    splits:              [],
    smoothedPath:        [],
    loopPointsEarned:    0,
  };

  const hasRoute = Array.isArray(session.smoothedPath) && session.smoothedPath.length > 1;

  // ── Loop Points spring animation ─────────────────────────────────────────
  const lpScale   = useRef(new Animated.Value(0.3)).current;
  const lpOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!session.loopPointsEarned || session.loopPointsEarned <= 0) return;

    const handle = setTimeout(() => {
      Animated.sequence([
        Animated.parallel([
          Animated.spring(lpScale, {
            toValue: 1,
            tension: 40,
            friction: 7,
            useNativeDriver: true,
          }),
          Animated.timing(lpOpacity, {
            toValue: 1,
            duration: 200,
            useNativeDriver: true,
          }),
        ]),
        Animated.delay(1500),
        Animated.timing(lpOpacity, {
          toValue: 0,
          duration: 600,
          useNativeDriver: true,
        }),
      ]).start();
    }, 400);

    return () => clearTimeout(handle);
  }, []);

  function fitRoute() {
    if (!hasRoute || !mapRef.current) return;
    mapRef.current.fitToCoordinates(session.smoothedPath, {
      edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
      animated: false,
    });
  }

  // ── Render ──────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>

      {/* Decorative blob */}
      <View style={styles.blob} pointerEvents="none" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Route map snapshot */}
        {hasRoute && (
          <View style={[styles.mapWrap, { borderColor: colors.border }]}>
            <MapView
              ref={mapRef}
              style={styles.map}
              provider={PROVIDER_GOOGLE}
              scrollEnabled={false}
              zoomEnabled={false}
              rotateEnabled={false}
              pitchEnabled={false}
              mapType="standard"
              onMapReady={fitRoute}
            >
              <Polyline
                coordinates={session.smoothedPath}
                strokeColor={colors.accent}
                strokeWidth={4}
                lineCap="round"
                lineJoin="round"
              />
            </MapView>
          </View>
        )}

        {/* Success header */}
        <View style={styles.header}>
          <View style={[styles.iconCircle, { backgroundColor: colors.greenCard }]}>
            <Ionicons name="checkmark-circle" size={52} color={colors.success} />
          </View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Route Complete!</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Your route has been saved successfully.
          </Text>
        </View>

        {/* 2×2 Stats grid */}
        <View style={styles.statsGrid}>
          <StatTile
            label="DISTANCE"
            value={formatDistance(session.distanceMetres)}
            colors={colors}
          />
          <StatTile
            label="DURATION"
            value={formatDuration(session.durationSeconds)}
            accent
            colors={colors}
          />
          <StatTile
            label="AVG PACE"
            value={formatPace(session.avgPaceSecondsPerKm)}
            colors={colors}
          />
          <StatTile
            label="ELEVATION"
            value={`↑ ${Math.round(session.elevationGainMetres ?? 0)} m`}
            colors={colors}
          />
        </View>

        {/* Splits table */}
        {session.splits && session.splits.length > 0 && (
          <View style={[styles.splitsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.splitsTitle, { color: colors.textPrimary }]}>Splits</Text>

            <View style={[styles.splitsHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.splitsHeaderCell, { color: colors.textMuted }]}>KM</Text>
              <Text style={[styles.splitsHeaderCell, { color: colors.textMuted }]}>PACE</Text>
              <Text style={[styles.splitsHeaderCell, { color: colors.textMuted }]}>ELEV</Text>
            </View>

            {session.splits.map((split) => (
              <SplitRow
                key={split.km}
                split={split}
                avgPaceSecondsPerKm={session.avgPaceSecondsPerKm}
                colors={colors}
              />
            ))}
          </View>
        )}

        {/* Action buttons */}
        <View style={styles.actions}>
          <Pressable
            onPress={() => router.replace('/(tabs)/LiveTrackingScreen')}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.accent, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <Ionicons name="map" size={18} color="#fff" />
            <Text style={styles.primaryText}>Back to Map</Text>
          </Pressable>

          <Pressable
            onPress={() => router.replace('/(tabs)/DashboardScreen')}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { borderColor: colors.border, backgroundColor: colors.surface, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <Text style={[styles.secondaryText, { color: colors.textPrimary }]}>
              Back to Dashboard
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Loop Points badge — centred overlay, springs in then fades out */}
      {session.loopPointsEarned > 0 && (
        <Animated.View
          style={[
            styles.loopBadge,
            { backgroundColor: colors.accent, opacity: lpOpacity, transform: [{ scale: lpScale }] },
          ]}
          pointerEvents="none"
        >
          <Text style={styles.loopValue}>+{session.loopPointsEarned}</Text>
          <Text style={styles.loopLabel}>Loop Points</Text>
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  blob: {
    position: 'absolute',
    top: -60,
    right: -60,
    width: 200,
    height: 200,
    borderRadius: 999,
    backgroundColor: '#dcfce7',
    opacity: 0.4,
    zIndex: 0,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 16,
  },

  // Map snapshot
  mapWrap: {
    height: 220,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
  },
  map: {
    flex: 1,
  },

  // Header
  header: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },

  // Stats 2×2
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statTile: {
    width: '47.5%',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 16,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  statTileValue: {
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 4,
  },
  statTileLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },

  // Splits
  splitsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  splitsTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 12,
  },
  splitsHeader: {
    flexDirection: 'row',
    paddingBottom: 8,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  splitsHeaderCell: {
    flex: 1,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  splitRow: {
    flexDirection: 'row',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  splitKm: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  splitPace: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  splitElev: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },

  // Loop Points badge
  loopBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '38%',
    borderRadius: 24,
    paddingHorizontal: 32,
    paddingVertical: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 12,
  },
  loopValue: {
    color: '#fff',
    fontSize: 48,
    fontWeight: '900',
    letterSpacing: -1,
  },
  loopLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: 2,
  },

  // Actions
  actions: {
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryBtn: {
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
