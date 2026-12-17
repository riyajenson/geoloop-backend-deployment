import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Modal,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../context/ThemeContext";
import { useAuth } from "../../context/AuthContext";
import * as api from "../../api";

export default function FriendsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [tab, setTab] = useState("friends");
  const [friends, setFriends] = useState([]);
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Search within friends list (local filter)
  const [searchQuery, setSearchQuery] = useState("");

  // Add Friend modal
  const [modalVisible, setModalVisible] = useState(false);
  const [modalSearchQuery, setModalSearchQuery] = useState("");
  const [modalSearchResults, setModalSearchResults] = useState([]);
  const [modalSearching, setModalSearching] = useState(false);
  const [sendingRequest, setSendingRequest] = useState(null); // track which user_id is being sent
  const hasLoadedOnce = useRef(false);

  // ─── Data Loading ───────────────────────────────────────────────

  const loadData = useCallback(async () => {
    try {
      const [friendsData, pendingData] = await Promise.all([
        api.getFriends(),
        api.getPendingRequests(),
      ]);
      setFriends(friendsData || []);
      setPending(pendingData || []);
    } catch (err) {
      console.warn("Failed to load friends data:", err.message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        if (!hasLoadedOnce.current) {
          setLoading(true);
        }
        await loadData();
        if (active) {
          hasLoadedOnce.current = true;
          setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
    }, [loadData]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  // Clear search when switching tabs
  useEffect(() => {
    if (tab !== "friends") {
      setSearchQuery("");
    }
  }, [tab]);

  // ─── Friend search (local filter on friends list) ──────────────

  const filteredFriends = searchQuery.trim()
    ? friends.filter((f) =>
        (f.username || "").toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : friends;

  // ─── Modal: Search users to add ────────────────────────────────

  async function handleModalSearch(q) {
    setModalSearchQuery(q);
    if (q.trim().length >= 2) {
      setModalSearching(true);
      try {
        const results = await api.searchFriends(q.trim());
        setModalSearchResults(results || []);
      } catch (err) {
        console.warn("Search failed:", err.message);
        setModalSearchResults([]);
      } finally {
        setModalSearching(false);
      }
    } else {
      setModalSearchResults([]);
    }
  }

  async function handleSendRequest(receiverId) {
    setSendingRequest(receiverId);
    try {
      await api.sendFriendRequest(receiverId);
      // Update the search results to reflect the new status
      setModalSearchResults((prev) =>
        prev.map((u) =>
          u.id === receiverId ? { ...u, relationship_status: "pending_sent" } : u,
        ),
      );
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to send friend request");
    } finally {
      setSendingRequest(null);
    }
  }

  // ─── Accept / Reject pending requests ─────────────────────────

  async function handleAccept(requestId) {
    try {
      await api.acceptFriendRequest(requestId);
      setPending((prev) => prev.filter((r) => r.request_id !== requestId));
      // Refresh friends list to include the new friend
      const updatedFriends = await api.getFriends();
      setFriends(updatedFriends || []);
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to accept request");
    }
  }

  async function handleReject(requestId) {
    try {
      await api.rejectFriendRequest(requestId);
      setPending((prev) => prev.filter((r) => r.request_id !== requestId));
    } catch (err) {
      Alert.alert("Error", err.message || "Failed to reject request");
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────

  function getRelationshipIcon(status) {
    switch (status) {
      case "friend":
        return { icon: "checkmark-circle", color: colors.success, disabled: true };
      case "pending_sent":
        return { icon: "time", color: colors.warning, disabled: true };
      case "pending_received":
        return { icon: "arrow-down-circle", color: colors.aqua, disabled: true };
      default:
        return { icon: "person-add", color: "#fff", disabled: false };
    }
  }

  function getStatusLabel(status) {
    switch (status) {
      case "friend":
        return "Friends";
      case "pending_sent":
        return "Sent";
      case "pending_received":
        return "Received";
      default:
        return "Add";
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
          Loading friends...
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
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>
            Friends
          </Text>
          <Pressable
            onPress={() => setModalVisible(true)}
            style={styles.backBtn}
          >
            <Ionicons name="add" size={22} color={colors.textPrimary} />
          </Pressable>
        </View>

        {/* ═══ Add Friend Modal ═══ */}
        <Modal
          visible={modalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setModalVisible(false)}
        >
          <View style={styles.modalContainer}>
            <View
              style={[
                styles.modalContent,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {/* Modal Header */}
              <View style={styles.modalHeader}>
                <Text
                  style={[styles.headerTitle, { color: colors.textPrimary }]}
                >
                  Add Friend
                </Text>
                <Pressable
                  onPress={() => {
                    setModalVisible(false);
                    setModalSearchQuery("");
                    setModalSearchResults([]);
                  }}
                  style={styles.backBtn}
                >
                  <Ionicons name="close" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>

              <View
                style={[
                  styles.searchWrap,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="search" size={18} color={colors.textMuted} />
                <TextInput
                  placeholder="Search by username..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.textPrimary }]}
                  value={modalSearchQuery}
                  onChangeText={handleModalSearch}
                  autoCapitalize="none"
                />
              </View>

              {/* Search loading indicator */}
              {modalSearching && (
                <View style={styles.searchingWrap}>
                  <ActivityIndicator size="small" color={colors.accent} />
                  <Text style={[styles.searchingText, { color: colors.textMuted }]}>
                    Searching...
                  </Text>
                </View>
              )}

              {/* Search results */}
              {modalSearchResults.length > 0 && (
                <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
                  {modalSearchResults.map((searchUser) => {
                    const rel = getRelationshipIcon(searchUser.relationship_status);
                    const isSending = sendingRequest === searchUser.id;

                    return (
                      <View key={searchUser.id} style={styles.userRow}>
                        <View
                          style={[
                            styles.avatar,
                            { backgroundColor: colors.aquaSoft },
                          ]}
                        >
                          {searchUser.avatar_url ? (
                            <Image source={{ uri: searchUser.avatar_url }} style={styles.avatarImg} />
                          ) : (
                            <Ionicons name="person" size={16} color={colors.aqua} />
                          )}
                        </View>
                        <View style={styles.userInfo}>
                          <Text
                            style={[
                              styles.userName,
                              { color: colors.textPrimary },
                            ]}
                          >
                            {searchUser.username}
                          </Text>
                          <Text
                            style={[
                              styles.userLevel,
                              { color: colors.textMuted },
                            ]}
                          >
                            {getStatusLabel(searchUser.relationship_status)}
                          </Text>
                        </View>
                        {isSending ? (
                          <ActivityIndicator size="small" color={colors.accent} />
                        ) : (
                          <Pressable
                            onPress={() => {
                              if (!rel.disabled) handleSendRequest(searchUser.id);
                            }}
                            disabled={rel.disabled}
                            style={[
                              styles.addBtn,
                              {
                                backgroundColor: rel.disabled
                                  ? colors.surface
                                  : colors.accent,
                                borderWidth: rel.disabled ? 1 : 0,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Ionicons
                              name={rel.icon}
                              size={14}
                              color={rel.color}
                            />
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </ScrollView>
              )}

              {/* No results */}
              {!modalSearching &&
                modalSearchQuery.trim().length >= 2 &&
                modalSearchResults.length === 0 && (
                  <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    No users found
                  </Text>
                )}
            </View>
          </View>
        </Modal>

        {/* ═══ Search (friends tab only) ═══ */}
        {tab === "friends" && (
          <View
            style={[
              styles.searchWrap,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              placeholder="Search friends..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.textPrimary }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
            />
          </View>
        )}

        {/* ═══ Tabs ═══ */}
        <View style={styles.tabRow}>
          {["friends", "pending"].map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[
                styles.tabPill,
                {
                  backgroundColor: tab === t ? colors.accent : colors.surface,
                  borderColor: tab === t ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: tab === t ? "#fff" : colors.textSecondary },
                ]}
              >
                {t === "friends"
                  ? `Friends (${friends.length})`
                  : `Pending (${pending.length})`}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* ═══ Friends List ═══ */}
        {tab === "friends" && (
          <>
            {filteredFriends.length === 0 && (
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="people-outline"
                  size={48}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  {searchQuery.trim()
                    ? "No friends match your search"
                    : "No friends yet. Tap + to add some!"}
                </Text>
              </View>
            )}
            {filteredFriends.map((f) => (
              <Pressable
                key={f.id}
                onPress={() =>
                  router.push({
                    pathname: "/(tabs)/FriendProfileScreen",
                    params: {
                      userId: f.id,
                      username: f.username ?? "",
                    },
                  })
                }
                style={({ pressed }) => [{ opacity: pressed ? 0.88 : 1 }]}
              >
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View
                    style={[styles.avatar, { backgroundColor: colors.accentSoft }]}
                  >
                    {f.avatar_url ? (
                      <Image source={{ uri: f.avatar_url }} style={styles.avatarImg} />
                    ) : (
                      <Ionicons name="person" size={18} color={colors.accent} />
                    )}
                  </View>
                  <View style={styles.userInfo}>
                    <Text style={[styles.userName, { color: colors.textPrimary }]}>
                      {f.username || "Unknown"}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </View>
              </Pressable>
            ))}
          </>
        )}

        {/* ═══ Pending Requests ═══ */}
        {tab === "pending" && (
          <>
            {pending.length === 0 && (
              <View style={styles.emptyContainer}>
                <Ionicons
                  name="mail-outline"
                  size={48}
                  color={colors.textMuted}
                />
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  No pending requests
                </Text>
              </View>
            )}
            {pending.map((r) => (
              <View
                key={r.request_id}
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View
                  style={[styles.avatar, { backgroundColor: colors.warningSoft }]}
                >
                  {r.sender_avatar ? (
                    <Image source={{ uri: r.sender_avatar }} style={styles.avatarImg} />
                  ) : (
                    <Ionicons name="person" size={18} color={colors.warning} />
                  )}
                </View>
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: colors.textPrimary }]}>
                    {r.sender_username || "Unknown"}
                  </Text>
                  <Text style={[styles.userLevel, { color: colors.textMuted }]}>
                    Wants to be friends
                  </Text>
                </View>
                <View style={styles.actionBtns}>
                  <Pressable
                    onPress={() => handleAccept(r.request_id)}
                    style={[styles.actBtn, { backgroundColor: colors.success }]}
                  >
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  </Pressable>
                  <Pressable
                    onPress={() => handleReject(r.request_id)}
                    style={[styles.actBtn, { backgroundColor: colors.danger }]}
                  >
                    <Ionicons name="close" size={16} color="#fff" />
                  </Pressable>
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerContent: { justifyContent: "center", alignItems: "center" },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28 },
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
  headerTitle: { fontSize: 20, fontWeight: "800" },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    gap: 10,
    marginBottom: 14,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: "500" },
  searchingWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
  },
  searchingText: { fontSize: 13, fontWeight: "600" },
  section: { borderWidth: 1, borderRadius: 18, padding: 14, marginBottom: 14 },
  sectionTitle: { fontSize: 14, fontWeight: "800", marginBottom: 10 },
  userRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarImg: { width: 42, height: 42, borderRadius: 14 },
  userInfo: { flex: 1 },
  userName: { fontSize: 15, fontWeight: "800", marginBottom: 2 },
  userLevel: { fontSize: 12, fontWeight: "600" },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tabRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  tabPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  tabText: { fontSize: 13, fontWeight: "700" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
  },
  dot: { width: 10, height: 10, borderRadius: 999 },
  actionBtns: { flexDirection: "row", gap: 6 },
  actBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    paddingVertical: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "600",
    marginTop: 12,
  },
  modalContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  modalContent: { width: "92%", borderRadius: 14, padding: 14, borderWidth: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
});
