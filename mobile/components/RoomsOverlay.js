import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, Modal, Pressable, ScrollView,
  RefreshControl, Share, StyleSheet, Text, TextInput, View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import * as api from "../api";

const MAX_ROOMS = 5;

export default function RoomsOverlay({ visible, onClose }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id;

  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState("list"); // list | create | join
  const [newRoomName, setNewRoomName] = useState("");
  const [creating, setCreating] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState(null);

  const loadRooms = useCallback(async () => {
    try {
      const result = await api.getMyRooms();
      const list = result?.rooms || result || [];
      setRooms(Array.isArray(list) ? list : []);
    } catch (err) {
      console.warn("Failed to load rooms:", err.message);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setLoading(true);
      setView("list");
      loadRooms().finally(() => setLoading(false));
    }
  }, [visible, loadRooms]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadRooms();
    setRefreshing(false);
  }, [loadRooms]);

  async function handleCreate() {
    const name = newRoomName.trim();
    if (!name) { Alert.alert("Error", "Please enter a room name"); return; }
    if (rooms.length >= MAX_ROOMS) { Alert.alert("Limit", `Max ${MAX_ROOMS} rooms.`); return; }
    setCreating(true);
    try {
      await api.createRoom(name);
      setNewRoomName("");
      setView("list");
      await loadRooms();
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to create room");
    } finally { setCreating(false); }
  }

  async function handleJoin() {
    const code = joinCode.trim();
    if (!code || code.length !== 6) { Alert.alert("Error", "Enter a valid 6-digit code"); return; }
    if (rooms.length >= MAX_ROOMS) { Alert.alert("Limit", `Max ${MAX_ROOMS} rooms.`); return; }
    setJoining(true);
    try {
      await api.joinRoom(code);
      setJoinCode("");
      setView("list");
      await loadRooms();
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to join room");
    } finally { setJoining(false); }
  }

  async function handleCopy(code, roomId) {
    try {
      await Clipboard.setStringAsync(code);
      setCopiedRoomId(roomId);
      setTimeout(() => setCopiedRoomId(null), 2000);
    } catch { Alert.alert("Error", "Failed to copy"); }
  }

  async function handleShare(roomName, code) {
    try { await Share.share({ message: code }); }
    catch { /* cancelled */ }
  }

  function handleRoomPress(room) {
    onClose();
    router.push({
      pathname: "/(tabs)/RoomDetailScreen",
      params: { roomId: room.id, roomName: room.name, roomCode: room.code, creatorId: room.creatorId },
    });
  }

  const isHost = (room) => room.creatorId === userId;

  function formatDate(dateStr) {
    if (!dateStr) return "";
    try { return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" }); }
    catch { return ""; }
  }

  // ─── Create View ─────────────────────────────────────────────
  function renderCreateView() {
    return (
      <View style={s.formWrap}>
        <View style={s.formHeader}>
          <Pressable onPress={() => setView("list")} style={s.formBack}>
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </Pressable>
          <Text style={[s.formTitle, { color: colors.textPrimary }]}>Create Room</Text>
          <View style={{ width: 38 }} />
        </View>
        <Text style={[s.formSub, { color: colors.textMuted }]}>
          Create a private room and invite friends with the code
        </Text>
        <View style={[s.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="text" size={18} color={colors.textMuted} />
          <TextInput
            placeholder="Room name..."
            placeholderTextColor={colors.textMuted}
            style={[s.input, { color: colors.textPrimary }]}
            value={newRoomName}
            onChangeText={setNewRoomName}
            maxLength={40}
            autoCapitalize="words"
          />
        </View>
        <Pressable
          onPress={handleCreate}
          disabled={creating}
          style={({ pressed }) => [s.formBtn, { backgroundColor: creating ? colors.textMuted : colors.accent, opacity: pressed ? 0.9 : 1 }]}
        >
          {creating ? <ActivityIndicator size="small" color="#fff" /> : (
            <><Ionicons name="rocket" size={18} color="#fff" /><Text style={s.formBtnText}>Create Room</Text></>
          )}
        </Pressable>
      </View>
    );
  }

  // ─── Join View ───────────────────────────────────────────────
  function renderJoinView() {
    return (
      <View style={s.formWrap}>
        <View style={s.formHeader}>
          <Pressable onPress={() => setView("list")} style={s.formBack}>
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
          </Pressable>
          <Text style={[s.formTitle, { color: colors.textPrimary }]}>Join Room</Text>
          <View style={{ width: 38 }} />
        </View>
        <Text style={[s.formSub, { color: colors.textMuted }]}>Enter the 6-digit code to join</Text>
        <View style={[s.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="key" size={18} color={colors.textMuted} />
          <TextInput
            placeholder="000000"
            placeholderTextColor={colors.textMuted}
            style={[s.input, s.codeInput, { color: colors.textPrimary }]}
            value={joinCode}
            onChangeText={(t) => setJoinCode(t.replace(/[^0-9]/g, "").slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
          />
        </View>
        <Pressable
          onPress={handleJoin}
          disabled={joining}
          style={({ pressed }) => [s.formBtn, { backgroundColor: joining ? colors.textMuted : colors.aqua, opacity: pressed ? 0.9 : 1 }]}
        >
          {joining ? <ActivityIndicator size="small" color="#fff" /> : (
            <><Ionicons name="enter" size={18} color="#fff" /><Text style={s.formBtnText}>Join Room</Text></>
          )}
        </Pressable>
      </View>
    );
  }

  // ─── List View ───────────────────────────────────────────────
  function renderListView() {
    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {/* Limit bar */}
        <View style={[s.limitBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={s.limitLeft}>
            <Ionicons name="grid" size={16} color={colors.accent} />
            <Text style={[s.limitText, { color: colors.textSecondary }]}>{rooms.length} / {MAX_ROOMS} rooms</Text>
          </View>
          <View style={[s.limitTrack, { backgroundColor: colors.accentSoft }]}>
            <View style={[s.limitFill, { backgroundColor: colors.accent, width: `${(rooms.length / MAX_ROOMS) * 100}%` }]} />
          </View>
        </View>

        {/* Action buttons */}
        <View style={s.actionRow}>
          <Pressable
            onPress={() => setView("create")}
            style={({ pressed }) => [s.actionBtn, { backgroundColor: colors.accent, opacity: pressed ? 0.9 : 1 }]}
          >
            <Ionicons name="add-circle" size={20} color="#fff" />
            <Text style={s.actionBtnText}>Create</Text>
          </Pressable>
          <Pressable
            onPress={() => setView("join")}
            style={({ pressed }) => [s.actionBtn, { backgroundColor: colors.aqua, opacity: pressed ? 0.9 : 1 }]}
          >
            <Ionicons name="enter" size={20} color="#fff" />
            <Text style={s.actionBtnText}>Join</Text>
          </Pressable>
        </View>

        {/* Room cards */}
        {rooms.length === 0 ? (
          <View style={s.emptyWrap}>
            <View style={[s.emptyIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="grid-outline" size={40} color={colors.accent} />
            </View>
            <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>No Rooms Yet</Text>
            <Text style={[s.emptyText, { color: colors.textMuted }]}>
              Create or join a room to compete!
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
                  s.roomCard,
                  { backgroundColor: colors.surface, borderColor: host ? colors.accent : colors.border, borderWidth: host ? 1.5 : 1, opacity: pressed ? 0.95 : 1 },
                ]}
              >
                <View style={s.cardTop}>
                  <View style={{ flex: 1 }}>
                    <View style={s.nameRow}>
                      <Text style={[s.roomName, { color: colors.textPrimary }]} numberOfLines={1}>{room.name}</Text>
                      {host && (
                        <View style={[s.hostBadge, { backgroundColor: colors.accentSoft }]}>
                          <Text style={{ fontSize: 10 }}>👑</Text>
                          <Text style={[s.hostText, { color: colors.accent }]}>Host</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[s.roomDate, { color: colors.textMuted }]}>
                      Joined {formatDate(room.joinedAt || room.createdAt)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
                <View style={s.cardBottom}>
                  <Pressable onPress={() => handleCopy(room.code, room.id)} style={[s.chip, { backgroundColor: colors.card }]}>
                    <Ionicons name={copied ? "checkmark" : "key"} size={12} color={copied ? colors.success : colors.textMuted} />
                    <Text style={[s.chipText, { color: copied ? colors.success : colors.textSecondary }]}>
                      {copied ? "Copied!" : room.code}
                    </Text>
                  </Pressable>
                  <View style={[s.chip, { backgroundColor: colors.warningSoft }]}>
                    <Ionicons name="star" size={12} color={colors.warning} />
                    <Text style={[s.chipText, { color: colors.textPrimary, fontWeight: "800" }]}>{room.userScore ?? 0}</Text>
                  </View>
                  <Pressable onPress={() => handleShare(room.name, room.code)} style={[s.shareBtn, { backgroundColor: colors.card }]}>
                    <Ionicons name="share-social" size={14} color={colors.aqua} />
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    );
  }

  // ─── Main Modal ──────────────────────────────────────────────
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={[s.sheet, { backgroundColor: colors.background, borderColor: colors.border }]}>
          {/* Handle bar */}
          <View style={s.handleWrap}>
            <View style={[s.handle, { backgroundColor: colors.textMuted }]} />
          </View>

          {/* Header */}
          {view === "list" && (
            <View style={s.sheetHeader}>
              <View style={s.sheetHeaderLeft}>
                <Text style={[s.sheetTitle, { color: colors.textPrimary }]}>Rooms</Text>
              </View>
              <Pressable onPress={onClose} style={[s.closeBtn, { backgroundColor: colors.surface }]}>
                <Ionicons name="close" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>
          )}

          {/* Content */}
          {loading ? (
            <View style={s.loadingWrap}>
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={[s.loadingText, { color: colors.textMuted }]}>Loading rooms...</Text>
            </View>
          ) : view === "create" ? renderCreateView()
            : view === "join" ? renderJoinView()
            : renderListView()}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, maxHeight: "80%", minHeight: 400, paddingHorizontal: 18, paddingBottom: 28 },
  handleWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 6 },
  handle: { width: 40, height: 4, borderRadius: 2, opacity: 0.4 },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  sheetHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  sheetIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  sheetTitle: { fontSize: 22, fontWeight: "900" },
  closeBtn: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  loadingWrap: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  loadingText: { fontSize: 14, fontWeight: "600", marginTop: 12 },

  // Limit bar
  limitBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
  limitLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  limitText: { fontSize: 13, fontWeight: "700" },
  limitTrack: { width: 60, height: 6, borderRadius: 999, overflow: "hidden" },
  limitFill: { height: "100%", borderRadius: 999 },

  // Actions
  actionRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 14 },
  actionBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },

  // Room card
  roomCard: { borderRadius: 18, padding: 14, marginBottom: 10 },
  cardTop: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 3 },
  roomName: { fontSize: 18, fontWeight: "800", flexShrink: 1 },
  hostBadge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  hostText: { fontSize: 10, fontWeight: "800" },
  roomDate: { fontSize: 12, fontWeight: "600" },
  cardBottom: { flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  chipText: { fontSize: 13, fontWeight: "700", letterSpacing: 1 },
  shareBtn: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center", marginLeft: "auto" },

  // Empty
  emptyWrap: { alignItems: "center", paddingVertical: 40, gap: 10 },
  emptyIcon: { width: 72, height: 72, borderRadius: 22, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontWeight: "800" },
  emptyText: { fontSize: 14, fontWeight: "600", textAlign: "center" },

  // Form views
  formWrap: { paddingTop: 4 },
  formHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  formBack: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  formTitle: { fontSize: 18, fontWeight: "800" },
  formSub: { fontSize: 13, fontWeight: "500", marginBottom: 16 },
  inputWrap: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, height: 50, gap: 10, marginBottom: 16 },
  input: { flex: 1, fontSize: 15, fontWeight: "600" },
  codeInput: { fontSize: 22, fontWeight: "800", letterSpacing: 8, textAlign: "center" },
  formBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14 },
  formBtnText: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
