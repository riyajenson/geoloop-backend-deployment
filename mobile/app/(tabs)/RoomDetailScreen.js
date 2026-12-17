import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import * as api from "../../api";

const RANK_MEDALS = ["🥇", "🥈", "🥉"];
const RANK_COLORS_LIGHT = ["#fef3c7", "#f0f0f0", "#fce7f3"];
const RANK_COLORS_DARK = ["#3a3520", "#2a2a30", "#3a202e"];

export default function RoomDetailScreen() {
  const router = useRouter();
  const { colors, isDarkMode } = useTheme();
  const { user } = useAuth();
  const params = useLocalSearchParams();

  const { roomId, roomName: paramRoomName, roomCode: paramRoomCode, creatorId: paramCreatorId } = params;

  const [room, setRoom] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const userId = user?.id;
  const isHost = (room?.creatorId || paramCreatorId) === userId;

  // ─── Reset state when roomId changes (critical for tab screen persistence) ──
  useEffect(() => {
    setLeaving(false);
    setCopied(false);
    setRoom(null);
    setLeaderboard([]);
    setLoading(true);
  }, [roomId]);

  // ─── Data Loading ───────────────────────────────────────────────

  const loadData = useCallback(async () => {
    if (!roomId) return;
    try {
      const [roomResult, lbResult] = await Promise.all([
        api.getRoomDetails(roomId).catch(() => null),
        api.getRoomLeaderboard(roomId).catch(() => null),
      ]);

      if (roomResult) {
        const roomData = roomResult?.room || roomResult;
        setRoom(roomData);
      }

      if (lbResult) {
        const lbData = lbResult?.leaderboard || lbResult;
        setLeaderboard(Array.isArray(lbData) ? lbData : []);
      }
    } catch (err) {
      console.warn("Failed to load room data:", err.message);
    }
  }, [roomId]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await loadData();
      setLoading(false);
    })();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  // ─── Leave Room ───────────────────────────────────────────────

  function handleLeavePress() {
    Alert.alert(
      "Leave Room",
      `Are you sure you want to leave "${paramRoomName || room?.name || "this room"}"?${
        isHost ? "\n\nYou are the host. If you're the last member, the room will be deleted." : ""
      }`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: doLeaveRoom },
      ]
    );
  }

  async function doLeaveRoom() {
    setLeaving(true);
    try {
      await api.leaveRoom(roomId);
      router.replace({
        pathname: "/(tabs)/RoomsScreen",
        params: { _refresh: Date.now().toString() },
      });
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to leave room");
    } finally {
      setLeaving(false);
    }
  }

  // ─── Copy Code ────────────────────────────────────────────────

  async function handleCopyCode() {
    const code = room?.code || paramRoomCode;
    if (!code) return;
    try {
      await Clipboard.setStringAsync(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      Alert.alert("Error", "Failed to copy code");
    }
  }

  // ─── Share Code ───────────────────────────────────────────────

  async function handleShare() {
    const name = room?.name || paramRoomName || "a room";
    const code = room?.code || paramRoomCode;
    if (!code) return;
    try {
      await Share.share({
        message: code,
      });
    } catch {
      // User cancelled
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────

  function formatDate(dateStr) {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    } catch {
      return "";
    }
  }

  function getInitial(username) {
    return (username || "?")[0].toUpperCase();
  }

  // ─── Render ───────────────────────────────────────────────────

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, styles.centerContent, { backgroundColor: colors.background }]}
        edges={["top"]}
      >
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Loading room...
        </Text>
      </SafeAreaView>
    );
  }

  const displayCode = room?.code || paramRoomCode || "------";
  const displayName = room?.name || paramRoomName || "Room";
  const memberCount = room?.memberCount ?? leaderboard.length;
  const maxMembers = room?.maxMembers ?? 20;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: 10 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
        }
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {displayName}
          </Text>
          <Pressable onPress={handleShare} style={styles.backBtn}>
            <Ionicons name="share-social" size={20} color={colors.aqua} />
          </Pressable>
        </View>

        {/* ═══ Room Info Card ═══ */}
        <View
          style={[
            styles.infoCard,
            {
              backgroundColor: colors.surface,
              borderColor: isHost ? colors.accent : colors.border,
              borderWidth: isHost ? 1.5 : 1,
            },
          ]}
        >
          {/* Room name */}
          <View style={styles.infoTop}>
            <View style={styles.infoTitleWrap}>
              <Text style={[styles.infoTitle, { color: colors.textPrimary }, {fontSize: 30}]} numberOfLines={1}>
                {displayName}
              </Text>
              {isHost && (
                <View style={[styles.hostBadge, { backgroundColor: "black" }]}>
                  <Text style={[styles.hostText, { color: "white" }]}>You&apos;re the host</Text>
                </View>
              )}
            </View>
          </View>

          {/* Code section */}
          <Pressable
            onPress={handleCopyCode}
            style={[styles.codeSection, { backgroundColor: colors.card }]}
          >
            <View style={styles.codeLabelRow}>
              <Ionicons name="key" size={14} color={colors.textMuted} />
              <Text style={[styles.codeLabel, { color: colors.textMuted }]}>ROOM CODE</Text>
            </View>
            <View style={styles.codeValueRow}>
              <Text style={[styles.codeValue, { color: colors.textPrimary }]}>
                {displayCode}
              </Text>
              <View style={[styles.copyBadge, { backgroundColor: copied ? colors.success : colors.accentSoft }]}>
                <Ionicons
                  name={copied ? "checkmark" : "copy"}
                  size={14}
                  color={copied ? "#fff" : colors.accent}
                />
                <Text
                  style={[
                    styles.copyText,
                    { color: copied ? "#fff" : colors.accent },
                  ]}
                >
                  {copied ? "Copied!" : "Copy"}
                </Text>
              </View>
            </View>
          </Pressable>

          {/* Stats row */}
          <View style={styles.statsRow}>
            <View style={[styles.statItem, { backgroundColor: colors.card }]}>
              <Ionicons name="people" size={16} color={colors.aqua} />
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                {memberCount}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                / {maxMembers}
              </Text>
            </View>
            <View style={[styles.statItem, { backgroundColor: colors.card }]}>
              <Ionicons name="calendar" size={16} color={colors.warning} />
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                {formatDate(room?.createdAt)}
              </Text>
            </View>
          </View>
        </View>

        {/* ═══ Leaderboard ═══ */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionLeft}>
            <Text style={styles.sectionEmoji}>🏆</Text>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Leaderboard
            </Text>
          </View>
          <View style={[styles.memberCountPill, { backgroundColor: colors.accentSoft }]}>
            <Text style={[styles.memberCountText, { color: colors.accent }]}>
              {leaderboard.length} {leaderboard.length === 1 ? "member" : "members"}
            </Text>
          </View>
        </View>

        {leaderboard.length === 0 ? (
          <View style={[styles.emptyLb, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="trophy-outline" size={36} color={colors.textMuted} />
            <Text style={[styles.emptyLbText, { color: colors.textMuted }]}>
              No scores yet. Start playing!
            </Text>
          </View>
        ) : (
          leaderboard.map((entry, index) => {
            const isMe = entry.userId === userId;
            const rank = entry.rank ?? index + 1;
            const isTop3 = rank <= 3;
            const rankBgColors = isDarkMode ? RANK_COLORS_DARK : RANK_COLORS_LIGHT;

            return (
              <View
                key={entry.userId || index}
                style={[
                  styles.lbRow,
                  {
                    backgroundColor: isTop3
                      ? rankBgColors[rank - 1]
                      : colors.surface,
                    borderColor: isMe ? colors.accent : colors.border,
                    borderWidth: isMe ? 1.5 : 1,
                  },
                ]}
              >
                {/* Rank */}
                <View style={styles.lbRankWrap}>
                  {isTop3 ? (
                    <Text style={styles.lbMedal}>{RANK_MEDALS[rank - 1]}</Text>
                  ) : (
                    <Text style={[styles.lbRankNum, { color: colors.textMuted }]}>
                      {rank}
                    </Text>
                  )}
                </View>

                {/* Avatar (letter) */}
                <View
                  style={[
                    styles.lbAvatar,
                    {
                      backgroundColor: isMe ? colors.accentSoft : colors.aquaSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.lbAvatarText,
                      { color: isMe ? colors.accent : colors.aqua },
                    ]}
                  >
                    {getInitial(entry.username)}
                  </Text>
                </View>

                {/* Name + joined */}
                <View style={styles.lbInfo}>
                  <View style={styles.lbNameRow}>
                    <Text
                      style={[styles.lbName, { color: colors.textPrimary }]}
                      numberOfLines={1}
                    >
                      {entry.username || "Unknown"}
                    </Text>
                    {isMe && (
                      <View style={[styles.youBadge, { backgroundColor: colors.accent }]}>
                        <Text style={styles.youBadgeText}>YOU</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.lbJoined, { color: colors.textMuted }]}>
                    Joined {formatDate(entry.joinedAt)}
                  </Text>
                </View>

                {/* Score */}
                <View style={styles.lbScoreWrap}>
                  <Ionicons name="star" size={14} color={colors.warning} />
                  <Text style={[styles.lbScore, { color: colors.textPrimary }]}>
                    {entry.score ?? 0}
                  </Text>
                </View>
              </View>
            );
          })
        )}

        {/* ═══ Leave Room ═══ */}
        <Pressable
          onPress={handleLeavePress}
          disabled={leaving}
          style={({ pressed }) => [
            styles.leaveBtn,
            {
              backgroundColor: leaving ? colors.textMuted : colors.danger,
              opacity: pressed ? 0.9 : 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            },
          ]}
        >
          {leaving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <>
              <Ionicons name="exit" size={18} color="#fff" />
              <Text style={styles.leaveBtnText}>Leave Room</Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { justifyContent: "center", alignItems: "center" },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 40 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18, fontWeight: "800", flex: 1, textAlign: "center", marginHorizontal: 8 },

  // Info card
  infoCard: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
  },
  infoTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
   
  },
  infoIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  infoTitleWrap: { flex: 1, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  infoTitle: { fontSize: 18, fontWeight: "800", marginBottom: 4 },
  hostBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  hostIcon: { fontSize: 11 },
  hostText: { fontSize: 11, fontWeight: "700" },

  // Code section
  codeSection: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  codeLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  codeLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  codeValueRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  codeValue: {
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 6,
  },
  copyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  copyText: { fontSize: 12, fontWeight: "700" },

  // Stats
  statsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  statValue: { fontSize: 14, fontWeight: "800" },
  statLabel: { fontSize: 12, fontWeight: "600" },

  // Section header
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionEmoji: { fontSize: 18 },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  memberCountPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  memberCountText: { fontSize: 12, fontWeight: "700" },

  // Empty leaderboard
  emptyLb: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
    gap: 12,
    borderWidth: 1,
    borderRadius: 18,
    marginBottom: 20,
  },
  emptyLbText: { fontSize: 14, fontWeight: "600" },

  // Leaderboard row
  lbRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  lbRankWrap: {
    width: 30,
    alignItems: "center",
  },
  lbMedal: { fontSize: 20 },
  lbRankNum: { fontSize: 15, fontWeight: "800" },
  lbAvatar: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  lbAvatarText: { fontSize: 16, fontWeight: "800" },
  lbInfo: { flex: 1 },
  lbNameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  lbName: { fontSize: 15, fontWeight: "800", flexShrink: 1 },
  youBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  youBadgeText: { color: "#fff", fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
  lbJoined: { fontSize: 11, fontWeight: "600" },
  lbScoreWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  lbScore: { fontSize: 16, fontWeight: "900" },

  // Leave button
  leaveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  leaveBtnText: { color: "#fff", fontSize: 15, fontWeight: "800" },

  loadingText: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 12,
  },
});
