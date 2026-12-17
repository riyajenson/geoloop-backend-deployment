import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import MapView, { Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import RoomsOverlay from '../../components/RoomsOverlay';
import AccuracyHalo from '../../components/tracking/AccuracyHalo';
import CurrentPositionMarker from '../../components/tracking/CurrentPositionMarker';
import PacePolyline from '../../components/tracking/PacePolyline';
import SplitToast from '../../components/tracking/SplitToast';
import StatsHUD from '../../components/tracking/StatsHUD';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { completeTracking } from '../../api';
import {
  startSession,
  stopSession,
  pauseSession,
  resumeSession,
  setLastServerResult,
} from '../../lib/tracking/trackingSession';

// ── Pace helpers (kept in sync with PacePolyline thresholds) ─────────────────
const PACE_FAST = 270;
const PACE_MED  = 360;
const PACE_SLOW = 480;

function getPaceBucket(secPerKm) {
  if (!secPerKm || secPerKm <= 0) return 'unknown';
  if (secPerKm < PACE_FAST) return 'fast';
  if (secPerKm < PACE_MED)  return 'medium';
  if (secPerKm < PACE_SLOW) return 'slow';
  return 'very-slow';
}

function paceToColor(secPerKm) {
  const b = getPaceBucket(secPerKm);
  if (b === 'fast')      return '#00C853';
  if (b === 'medium')    return '#FFAB00';
  if (b === 'slow')      return '#FF6D00';
  if (b === 'very-slow') return '#D50000';
  return '#c0092e';
}

const TOP_CONTROLS_HEIGHT  = 58;
const MIN_STOP_DISTANCE_M  = 100;  // stop button disabled below this

export default function LiveTrackingScreen() {
  const router      = useRouter();
  const insets      = useSafeAreaInsets();
  const { colors }  = useTheme();
  const toast       = useToast();

  // ── State ──────────────────────────────────────────────────────────────────
  const [initialLocation, setInitialLocation] = useState(null);
  const [locationError, setLocationError]     = useState(null);
  const [gpsStatus, setGpsStatus]             = useState(null);   // { accuracy, gateM, acquiring }
  const [sessionActive, setSessionActive]     = useState(false);
  const [isPaused, setIsPaused]               = useState(false);
  const [isCalculating, setIsCalculating]     = useState(false);
  const [roomsVisible, setRoomsVisible]       = useState(false);
  const [currentCoord, setCurrentCoord]       = useState(null);
  const [accuracyM, setAccuracyM]             = useState(20);
  const [heading, setHeading]                 = useState(0);
  const [paceSegments, setPaceSegments]       = useState([]);
  const [currentSegment, setCurrentSegment]   = useState([]);
  const [activeSplit, setActiveSplit]         = useState(null);
  const [stats, setStats] = useState({
    distanceM: 0, durationSeconds: 0, paceSecondsPerKm: 0, elevationGainM: 0,
  });

  // ── Refs ───────────────────────────────────────────────────────────────────
  const mapRef               = useRef(null);
  const sessionActiveRef     = useRef(false);   // for closure-safe cleanup
  const currentSegmentRef    = useRef([]);       // mirrors currentSegment for onPoint closure
  const currentPaceBucketRef = useRef(null);
  const segmentPaceRef       = useRef(0);
  const splitTimerRef        = useRef(null);

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? 28 : 0);

  const mapPadding = useMemo(() => ({
    top:    TOP_CONTROLS_HEIGHT,
    right:  18,
    bottom: Math.max(insets.bottom, 14) + (sessionActive ? 230 : 80),
    left:   18,
  }), [insets.bottom, sessionActive]);

  // ── Initial location ───────────────────────────────────────────────────────
  useEffect(() => {
    async function fetchLocation() {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationError('Location permission denied.');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setInitialLocation({
        latitude:  loc.coords.latitude,
        longitude: loc.coords.longitude,
      });
    }
    fetchLocation();
  }, []);

  // ── Cleanup on unmount ─────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (sessionActiveRef.current) stopSession();
      if (splitTimerRef.current) clearTimeout(splitTimerRef.current);
    };
  }, []);

  // ── Stop session on tab blur ───────────────────────────────────────────────
  useFocusEffect(
    useCallback(() => {
      return () => {
        if (sessionActiveRef.current) {
          stopSession();
          sessionActiveRef.current = false;
          setSessionActive(false);
          setIsCalculating(false);
          resetTrackingState();
        }
      };
    }, [])
  );

  // ── Helpers ────────────────────────────────────────────────────────────────

  function resetTrackingState() {
    setGpsStatus(null);
    setCurrentCoord(null);
    setAccuracyM(20);
    setHeading(0);
    setPaceSegments([]);
    setCurrentSegment([]);
    setActiveSplit(null);
    setIsPaused(false);
    setStats({ distanceM: 0, durationSeconds: 0, paceSecondsPerKm: 0, elevationGainM: 0 });
    currentSegmentRef.current    = [];
    currentPaceBucketRef.current = null;
    segmentPaceRef.current       = 0;
  }

  // ── Handlers ───────────────────────────────────────────────────────────────

  // Android 12+ lets users grant "approximate" location, which is only
  // accurate to a few hundred metres, so every reading fails the accuracy gate.
  async function ensurePreciseLocation() {
    let perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Location needed', 'Please allow location access to start tracking.');
      return false;
    }
    if (Platform.OS !== 'android' || perm.android?.accuracy !== 'coarse') return true;

    return new Promise((resolve) => {
      Alert.alert(
        'Precise location needed',
        'GeoLoop is set to approximate location, which is only accurate to a few hundred metres. '
          + "Your route and distance can't be recorded without precise location.",
        [
          { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Open settings', onPress: () => { Linking.openSettings(); resolve(false); } },
          {
            text: 'Use precise',
            onPress: async () => {
              // Re-requesting shows Android's "upgrade to precise" dialog
              perm = await Location.requestForegroundPermissionsAsync();
              if (perm.android?.accuracy === 'fine') return resolve(true);
              Alert.alert(
                'Still approximate',
                "Turn on \"Use precise location\" in GeoLoop's location settings, then start again.",
                [
                  { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
                  { text: 'Open settings', onPress: () => { Linking.openSettings(); resolve(false); } },
                ]
              );
            },
          },
        ],
        { cancelable: false }
      );
    });
  }

  async function handleStart() {
    if (!(await ensurePreciseLocation())) return;

    resetTrackingState();
    setSessionActive(true);
    sessionActiveRef.current = true;

    try {
      await startSession({

        onGpsStatus(status) {
          setGpsStatus(status);
        },

        onPoint({ point, distanceM, durationSeconds, heading: hdg, currentPaceSecondsPerKm: pace, elevationGainM: elev }) {
          const coord  = { latitude: point.lat, longitude: point.lng };
          const bucket = getPaceBucket(pace);

          setCurrentCoord(coord);
          setAccuracyM(point.accuracy ?? 20);
          setHeading(hdg);
          setStats({ distanceM, durationSeconds, paceSecondsPerKm: pace, elevationGainM: elev });

          // Pace segment: when bucket changes, finalise old segment → start new
          if (bucket !== currentPaceBucketRef.current) {
            if (currentPaceBucketRef.current !== null && currentSegmentRef.current.length > 0) {
              const finished = {
                coords: [...currentSegmentRef.current, coord],
                pace:   segmentPaceRef.current,
              };
              setPaceSegments(prev => [...prev, finished]);
            }
            currentPaceBucketRef.current = bucket;
            segmentPaceRef.current       = pace;
            currentSegmentRef.current    = [coord];
            setCurrentSegment([coord]);
          } else {
            const next = [...currentSegmentRef.current, coord];
            currentSegmentRef.current = next;
            setCurrentSegment(next);
          }

          mapRef.current?.animateCamera(
            { center: coord, heading: hdg, zoom: 17 },
            { duration: 500 }
          );
        },

        onAutoPause() {
          setIsPaused(true);
          toast.warning('Auto-paused — you stopped moving');
        },

        onAutoResume() {
          setIsPaused(false);
          toast.success('Resumed');
        },

        onSplit(split) {
          if (splitTimerRef.current) clearTimeout(splitTimerRef.current);
          setActiveSplit(split);
          splitTimerRef.current = setTimeout(() => {
            setActiveSplit(null);
            splitTimerRef.current = null;
          }, 4000);
        },
      });
    } catch (err) {
      sessionActiveRef.current = false;
      setSessionActive(false);
      resetTrackingState();
      Alert.alert('Tracking error', err?.message || 'Could not start tracking. Try again.');
    }
  }

  async function handlePauseResume() {
    if (isPaused) {
      await resumeSession();
      setIsPaused(false);
    } else {
      pauseSession();
      setIsPaused(true);
    }
  }

  async function handleStop() {
    if (isCalculating) return;
    sessionActiveRef.current = false;
    setSessionActive(false);

    let summary;
    try {
      summary = stopSession();
    } catch {
      Alert.alert('Tracking Error', 'Could not read session data. Please try again.');
      return;
    }

    if (!summary.points || summary.points.length === 0) {
      Alert.alert('No Route Points', 'No GPS points were captured for this route.');
      resetTrackingState();
      return;
    }

    setIsCalculating(true);
    await uploadRoute(summary);
  }

  async function uploadRoute(summary) {
    const payload = {
      localSessionId:      summary.localSessionId,
      startedAt:           summary.startedAt,
      endedAt:             summary.endedAt,
      durationSeconds:     summary.durationSeconds,
      distanceMetres:      summary.distanceMetres,
      points:              summary.points,
      elevationGainMetres: summary.elevationGainMetres,
      avgPaceSecondsPerKm: summary.avgPaceSecondsPerKm,
      splits:              summary.splits,
    };

    const showResult = () => router.push({
      pathname: '/(tabs)/TerritoryResultScreen',
      params: {
        distanceMetres:  String(summary.distanceMetres),
        durationSeconds: String(summary.durationSeconds),
      },
    });

    try {
      setLastServerResult(await completeTracking(payload));
      resetTrackingState();
      router.push({
        pathname: '/(tabs)/TerritoryResultScreen',
        params: {
          distanceMetres:  String(summary.distanceMetres),
          durationSeconds: String(summary.durationSeconds),
        },
      });
    } catch {
      Alert.alert(
        'Upload Failed',
        "We couldn't save your route. Please try again.",
        [
          {
            text: 'Cancel', style: 'cancel',
            onPress: () => { resetTrackingState(); setIsCalculating(false); },
          },
          {
            // Not saved: the result screen shows the local estimate
            text: 'See summary',
            onPress: () => { setLastServerResult(null); resetTrackingState(); showResult(); },
          },
          { text: 'Try Again', onPress: () => uploadRoute(summary) },
        ]
      );
    } finally {
      setIsCalculating(false);
    }
  }

  function centerOnMe() {
    const target = currentCoord ?? initialLocation;
    if (!target || !mapRef.current) return;
    mapRef.current.animateCamera({ center: target, zoom: 17 }, { duration: 800 });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const mapCenter = currentCoord ?? initialLocation;

  return (
    <View style={styles.container}>

      {/* Map — fills entire screen */}
      {mapCenter ? (
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={PROVIDER_GOOGLE}
          initialCamera={{ center: mapCenter, pitch: 0, heading: 0, zoom: 17 }}
          showsUserLocation={!sessionActive}
          showsMyLocationButton={false}
          showsCompass={false}
          rotateEnabled={false}
          scrollEnabled={!sessionActive}
          pitchEnabled={false}
          mapType="standard"
          mapPadding={mapPadding}
        >
          {sessionActive && currentCoord && (
            <>
              <AccuracyHalo coordinate={currentCoord} accuracyM={accuracyM} />
              <PacePolyline segments={paceSegments} />
              {currentSegment.length > 1 && (
                <Polyline
                  coordinates={currentSegment}
                  strokeColor={paceToColor(stats.paceSecondsPerKm)}
                  strokeWidth={5}
                  lineCap="round"
                  lineJoin="round"
                />
              )}
              <CurrentPositionMarker coordinate={currentCoord} heading={heading} />
            </>
          )}
        </MapView>
      ) : (
        <View style={[styles.mapPlaceholder, { backgroundColor: colors.background }]}>
          {locationError ? (
            <>
              <Ionicons name="location-outline" size={40} color={colors.textMuted} />
              <Text style={[styles.placeholderText, { color: colors.textMuted }]}>{locationError}</Text>
            </>
          ) : (
            <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
              Finding your location…
            </Text>
          )}
        </View>
      )}

      {/* Top overlay — notifications / rooms / settings */}
      <View style={[styles.topOverlay, { paddingTop: topInset + 8 }]}>
        <Pressable
          onPress={() => router.push('/(tabs)/NotificationsScreen')}
          style={[styles.iconBtn, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
        </Pressable>

        <Pressable
          onPress={() => setRoomsVisible(true)}
          style={({ pressed }) => [
            styles.roomsBtn,
            { backgroundColor: colors.accent, opacity: pressed ? 0.9 : 1 },
          ]}
        >
          <Text style={styles.roomsBtnText}>Rooms</Text>
          <Ionicons name="chevron-forward" size={16} color="rgba(255,255,255,0.78)" />
        </Pressable>

        <Pressable
          onPress={() => router.push('/(tabs)/profile/settings')}
          style={[styles.iconBtn, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="settings-outline" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* Split toast — top-centre, below top overlay */}
      {activeSplit && (
        <View style={[styles.splitToastWrap, { top: topInset + TOP_CONTROLS_HEIGHT + 12 }]}>
          <SplitToast split={activeSplit} />
        </View>
      )}

      {/* Recenter — only when not tracking */}
      {!sessionActive && mapCenter && (
        <Pressable
          onPress={centerOnMe}
          style={[
            styles.recenterBtn,
            {
              backgroundColor: colors.surface,
              bottom: Math.max(insets.bottom, 14) + 90,
            },
          ]}
        >
          <Ionicons name="locate" size={22} color={colors.accent} />
        </Pressable>
      )}

      {/* Bottom overlay — StatsHUD + action buttons */}
      <View style={[styles.bottomOverlay, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        {sessionActive && (gpsStatus === null || gpsStatus.acquiring) && (
          <View style={[styles.gpsBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="navigate-circle-outline" size={18} color={colors.warning ?? colors.accent} />
            <Text style={[styles.gpsBannerText, { color: colors.textPrimary }]}>
              {gpsStatus?.accuracy != null
                ? `Waiting for GPS (±${Math.round(gpsStatus.accuracy)} m, need ≤${gpsStatus.gateM} m)…`
                : 'Waiting for GPS…'}
            </Text>
          </View>
        )}
        {sessionActive && (
          <StatsHUD
            distanceM={stats.distanceM}
            durationSeconds={stats.durationSeconds}
            paceSecondsPerKm={stats.paceSecondsPerKm}
            elevationGainM={stats.elevationGainM}
            isPaused={isPaused}
          />
        )}

        <View style={styles.actionRow}>
          {!sessionActive ? (
            <Pressable
              onPress={handleStart}
              style={({ pressed }) => [
                styles.primaryBtn,
                { backgroundColor: colors.accent, opacity: pressed ? 0.9 : 1 },
              ]}
            >
              <Ionicons name="navigate" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>START TRACKING</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                onPress={handlePauseResume}
                style={({ pressed }) => [
                  styles.pauseBtn,
                  { backgroundColor: colors.surface, opacity: pressed ? 0.9 : 1 },
                ]}
              >
                <Ionicons
                  name={isPaused ? 'play' : 'pause'}
                  size={20}
                  color={colors.textPrimary}
                />
                <Text style={[styles.pauseBtnText, { color: colors.textPrimary }]}>
                  {isPaused ? 'RESUME' : 'PAUSE'}
                </Text>
              </Pressable>

              <Pressable
                disabled={isCalculating || stats.distanceM < MIN_STOP_DISTANCE_M}
                onPress={handleStop}
                style={({ pressed }) => [
                  styles.stopBtn,
                  {
                    backgroundColor: colors.danger,
                    opacity: (isCalculating || stats.distanceM < MIN_STOP_DISTANCE_M)
                      ? 0.45
                      : pressed ? 0.9 : 1,
                  },
                ]}
              >
                <Ionicons
                  name={isCalculating ? 'analytics-outline' : 'stop'}
                  size={18}
                  color="#fff"
                />
                <Text style={styles.primaryBtnText}>
                  {isCalculating ? 'SAVING…' : 'STOP'}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </View>

      <RoomsOverlay visible={roomsVisible} onClose={() => setRoomsVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mapPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  gpsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 10,
  },
  gpsBannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  placeholderText: {
    fontSize: 14,
    fontWeight: '500',
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  roomsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 118,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  roomsBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  splitToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  recenterBtn: {
    position: 'absolute',
    right: 18,
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  pauseBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 4,
  },
  pauseBtnText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  stopBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
});
