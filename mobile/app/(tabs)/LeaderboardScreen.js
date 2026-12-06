import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import * as api from "../../api";

const MAX_ROOMS = 5;

export default function LeaderboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Create Room modal
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [creating, setCreating] = useState(false);

  // Join Room modal
  const [joinModalVisible, setJoinModalVisible] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);

  // Copied state for code tap feedback
  const [copiedRoomId, setCopiedRoomId] = useState(null);

  const userId = user?.id;

  // ─── Data Loading ───────────────────────────────────────────────

  const loadRooms = useCallback(async () => {
    try {
      const result = await api.getMyRooms();
      const roomsList = result?.rooms || result || [];
      setRooms(Array.isArray(roomsList) ? roomsList : []);
    } catch (err) {
      console.warn("Failed to load rooms:", err.message);
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await loadRooms();
      setLoading(false);
    })();
  }, [loadRooms]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadRooms();
    setRefreshing(false);
  }, [loadRooms]);

  // ─── Create Room ──────────────────────────────────────────────

  async function handleCreateRoom() {
    const name = newRoomName.trim();
    if (!name) {
      Alert.alert("Error", "Please enter a room name");
      return;
    }
    if (rooms.length >= MAX_ROOMS) {
      Alert.alert("Limit Reached", `You can only be in ${MAX_ROOMS} rooms at a time.`);
      return;
    }
    setCreating(true);
    try {
      await api.createRoom(name);
      setNewRoomName("");
      setCreateModalVisible(false);
      await loadRooms();
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to create room");
    } finally {
      setCreating(false);
    }
  }

  // ─── Join Room ────────────────────────────────────────────────

  async function handleJoinRoom() {
    const code = joinCode.trim();
    if (!code || code.length !== 6) {
      Alert.alert("Error", "Please enter a valid 6-digit room code");
      return;
    }
    if (rooms.length >= MAX_ROOMS) {
      Alert.alert("Limit Reached", `You can only be in ${MAX_ROOMS} rooms at a time.`);
      return;
    }
    setJoining(true);
    try {
      await api.joinRoom(code);
      setJoinCode("");
      setJoinModalVisible(false);
      await loadRooms();
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to join room");
    } finally {
      setJoining(false);
    }
  }

  // ─── Copy Code ────────────────────────────────────────────────

  async function handleCopyCode(code, roomId) {
    try {
      await Clipboard.setStringAsync(code);
      setCopiedRoomId(roomId);
      setTimeout(() => setCopiedRoomId(null), 2000);
    } catch {
      Alert.alert("Error", "Failed to copy code");
    }
  }

  // ─── Share Code ───────────────────────────────────────────────

  async function handleShareCode(roomName, code) {
    try {
      await Share.share({
        message: `Join my GeoLoop room "${roomName}"! Use code: ${code}`,
      });
    } catch {
      // User cancelled share — do nothing
    }
  }

  // ─── Navigate to Room Detail ──────────────────────────────────

  function handleRoomPress(room) {
    router.push({
      pathname: "/(tabs)/RoomDetailScreen",
      params: {
        roomId: room.id,
        roomName: room.name,
        roomCode: room.code,
        creatorId: room.creatorId,
      },
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────

  function isHost(room) {
    return room.creatorId === userId;
  }

  function formatDate(dateStr) {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    } catch {
      return "";
    }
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
          Loading rooms...
        </Text>
      </SafeAreaView>
    );
  }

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
          <View style={styles.headerLeft}>
            <View style={[styles.headerIcon, { backgroundColor: colors.warningSoft }]}>
              <Ionicons name="trophy" size={16} color={colors.warning} />
            </View>
            <Text style={[styles.brand, { color: colors.accent }]}>Rooms</Text>
          </View>
          <Pressable
            onPress={() => router.push("/(tabs)/profile/settings")}
            style={[styles.settingsBtn, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="settings-outline" size={20} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* Room count + limit indicator */}
        <View style={[styles.limitBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.limitLeft}>
            <Ionicons name="grid" size={16} color={colors.accent} />
            <Text style={[styles.limitText, { color: colors.textSecondary }]}>
              {rooms.length} / {MAX_ROOMS} rooms
            </Text>
          </View>
          <View style={[styles.limitTrack, { backgroundColor: colors.accentSoft }]}>
            <View
              style={[
                styles.limitFill,
                {
                  backgroundColor: colors.accent,
                  width: `${(rooms.length / MAX_ROOMS) * 100}%`,
                },
              ]}
            />
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={() => setCreateModalVisible(true)}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Ionicons name="add-circle" size={20} color="#fff" />
            <Text style={styles.actionBtnText}>Create Room</Text>
          </Pressable>
          <Pressable
            onPress={() => setJoinModalVisible(true)}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.aqua,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Ionicons name="enter" size={20} color="#fff" />
            <Text style={styles.actionBtnText}>Join Room</Text>
          </Pressable>
        </View>

        {/* ═══ Create Room Modal ═══ */}
        <Modal
          visible={createModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setCreateModalVisible(false)}
        >
          <View style={styles.modalContainer}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Create Room
                </Text>
                <Pressable
                  onPress={() => {
                    setCreateModalVisible(false);
                    setNewRoomName("");
                  }}
                  style={styles.closeBtn}
                >
                  <Ionicons name="close" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>

              <Text style={[styles.modalSubtext, { color: colors.textMuted }]}>
                Create a private room and invite friends with the code
              </Text>

              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Ionicons name="text" size={18} color={colors.textMuted} />
                <TextInput
                  placeholder="Room name..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, { color: colors.textPrimary }]}
                  value={newRoomName}
                  onChangeText={setNewRoomName}
                  maxLength={40}
                  autoCapitalize="words"
                />
              </View>

              <Pressable
                onPress={handleCreateRoom}
                disabled={creating}
                style={({ pressed }) => [
                  styles.modalActionBtn,
                  {
                    backgroundColor: creating ? colors.textMuted : colors.accent,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                {creating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="rocket" size={18} color="#fff" />
                    <Text style={styles.modalActionText}>Create Room</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* ═══ Join Room Modal ═══ */}
        <Modal
          visible={joinModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setJoinModalVisible(false)}
        >
          <View style={styles.modalContainer}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.modalHeader}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Join Room
                </Text>
                <Pressable
                  onPress={() => {
                    setJoinModalVisible(false);
                    setJoinCode("");
                  }}
                  style={styles.closeBtn}
                >
                  <Ionicons name="close" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>

              <Text style={[styles.modalSubtext, { color: colors.textMuted }]}>
                Enter the 6-digit code to join a room
              </Text>

              <View
                style={[
                  styles.inputWrap,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Ionicons name="key" size={18} color={colors.textMuted} />
                <TextInput
                  placeholder="000000"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.input, styles.codeInput, { color: colors.textPrimary }]}
                  value={joinCode}
                  onChangeText={(t) => setJoinCode(t.replace(/[^0-9]/g, "").slice(0, 6))}
                  keyboardType="number-pad"
                  maxLength={6}
                />
              </View>

              <Pressable
                onPress={handleJoinRoom}
                disabled={joining}
                style={({ pressed }) => [
                  styles.modalActionBtn,
                  {
                    backgroundColor: joining ? colors.textMuted : colors.aqua,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                {joining ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Ionicons name="enter" size={18} color="#fff" />
                    <Text style={styles.modalActionText}>Join Room</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        </Modal>

        {/* ═══ Room Cards ═══ */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            My Rooms
          </Text>
          {rooms.length > 0 && (
            <View style={[styles.countPill, { backgroundColor: colors.accentSoft }]}>
              <Text style={[styles.countPillText, { color: colors.accent }]}>
                {rooms.length}
              </Text>
            </View>
          )}
        </View>

        {rooms.length === 0 ? (
          <View style={[styles.emptyContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.emptyIconWrap, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="grid-outline" size={44} color={colors.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No Rooms Yet
            </Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              Create a room to compete with friends{"\n"}or join one with a 6-digit code!
            </Text>
          </View>
        ) : (
          rooms.map((room) => {
            const host = isHost(room);
            const copied = copiedRoomId === room.id;

            return (
              <Pressable
                key={room.id}
                onPress={() => handleRoomPress(room)}
                style={({ pressed }) => [
                  styles.roomCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: host ? colors.accent : colors.border,
                    borderWidth: host ? 1.5 : 1,
                    opacity: pressed ? 0.95 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                {/* Card top: icon + name + host badge */}
                <View style={styles.cardTop}>
                  <View
                    style={[
                      styles.roomIcon,
                      { backgroundColor: host ? colors.accentSoft : colors.aquaSoft },
                    ]}
                  >
                    <Ionicons
                      name={host ? "home" : "people"}
                      size={20}
                      color={host ? colors.accent : colors.aqua}
                    />
                  </View>
                  <View style={styles.cardInfo}>
                    <View style={styles.nameRow}>
                      <Text
                        style={[styles.roomName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {room.name}
                      </Text>
                      {host && (
                        <View style={[styles.hostBadge, { backgroundColor: colors.accentSoft }]}>
                          <Text style={styles.hostBadgeIcon}>👑</Text>
                          <Text style={[styles.hostBadgeText, { color: colors.accent }]}>
                            Host
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.roomDate, { color: colors.textMuted }]}>
                      Joined {formatDate(room.joinedAt || room.createdAt)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>

                {/* Card bottom: code + score + share */}
                <View style={styles.cardBottom}>
                  <Pressable
                    onPress={() => handleCopyCode(room.code, room.id)}
                    style={[styles.codeChip, { backgroundColor: colors.card }]}
                  >
                    <Ionicons
                      name={copied ? "checkmark" : "key"}
                      size={12}
                      color={copied ? colors.success : colors.textMuted}
                    />
                    <Text
                      style={[
                        styles.codeChipText,
                        { color: copied ? colors.success : colors.textSecondary },
                      ]}
                    >
                      {copied ? "Copied!" : room.code}
                    </Text>
                  </Pressable>

                  <View style={[styles.scoreChip, { backgroundColor: colors.warningSoft }]}>
                    <Ionicons name="star" size={12} color={colors.warning} />
                    <Text style={[styles.scoreChipText, { color: colors.textPrimary }]}>
                      {room.userScore ?? 0}
                    </Text>
                  </View>

                  <Pressable
                    onPress={() => handleShareCode(room.name, room.code)}
                    style={[styles.shareBtn, { backgroundColor: colors.card }]}
                  >
                    <Ionicons name="share-social" size={14} color={colors.aqua} />
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { justifyContent: "center", alignItems: "center" },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28 },

  // Header
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    fontSize: 26,
    fontWeight: "900",
    fontStyle: "italic",
  },
  settingsBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },

  // Limit bar
  limitBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  limitLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  limitText: { fontSize: 13, fontWeight: "700" },
  limitTrack: {
    width: 60,
    height: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
  limitFill: {
    height: "100%",
    borderRadius: 999,
  },

  // Action buttons
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 20 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  actionBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },

  // Section header
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  countPillText: { fontSize: 13, fontWeight: "800" },

  // Modal
  modalContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  modalContent: {
    width: "92%",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  modalSubtext: { fontSize: 13, fontWeight: "500", marginBottom: 16 },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 50,
    gap: 10,
    marginBottom: 16,
  },
  input: { flex: 1, fontSize: 15, fontWeight: "600" },
  codeInput: { fontSize: 22, fontWeight: "800", letterSpacing: 8, textAlign: "center" },
  modalActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
  modalActionText: { color: "#fff", fontSize: 15, fontWeight: "800" },

  // Room card
  roomCard: {
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  roomIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  cardInfo: { flex: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  roomName: { fontSize: 16, fontWeight: "800", flexShrink: 1 },
  hostBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  hostBadgeIcon: { fontSize: 10 },
  hostBadgeText: { fontSize: 10, fontWeight: "800" },
  roomDate: { fontSize: 12, fontWeight: "600" },
  cardBottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  codeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  codeChipText: { fontSize: 13, fontWeight: "700", letterSpacing: 1 },
  scoreChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  scoreChipText: { fontSize: 13, fontWeight: "800" },
  shareBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: "auto",
  },

  // Empty state
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
    gap: 12,
    borderWidth: 1,
    borderRadius: 20,
  },
  emptyIconWrap: {
    width: 76,
    height: 76,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
  },
  emptyText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 20,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 12,
  },
});
