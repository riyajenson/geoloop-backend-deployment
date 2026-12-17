import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import ProfileContent, {
  AVATAR_PRESETS,
} from "../../../components/profile/ProfileContent";
import { useTheme } from "../../../context/ThemeContext";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import * as api from "../../../api";
import {
  canUploadProfileImages,
  uploadProfileImage,
} from "../../../lib/profileStorage";

export default function PlayerProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editVisible, setEditVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingAvatar, setPendingAvatar] = useState(null);
  const [draft, setDraft] = useState({
    username: "",
    email: "",
    avatar_url: "",
    avatar_preset: "rocket",
    bio: "",
  });

  const hasLoadedOnce = useRef(false);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    if (!hasLoadedOnce.current) setLoading(true);
    try {
      const [p, s] = await Promise.all([
        api.getProfile(user.id),
        api.getStats(user.id),
      ]);
      setProfile(p);
      setStats(s);
    } catch (_e) {
      // Only show a toast on first load failure so we don't spam on every focus
      if (!hasLoadedOnce.current) {
        toast.warning("Couldn't load profile — check your connection");
      }
    } finally {
      hasLoadedOnce.current = true;
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const username =
    profile?.username || user?.user_metadata?.username || "Explorer";
  const email = profile?.email || user?.email || "";
  const avatarUrl = profile?.avatar_url || "";
  const avatarPreset = profile?.avatar_preset || "rocket";
  const bio = profile?.bio ?? "";
  const draftSelectedAvatar =
    AVATAR_PRESETS.find((item) => item.id === draft.avatar_preset) ||
    AVATAR_PRESETS[0];
  const uploadEnabled = canUploadProfileImages();

  function openEditor() {
    setDraft({
      username,
      email,
      avatar_url: avatarUrl,
      avatar_preset: avatarPreset,
      bio,
    });
    setPendingAvatar(null);
    setEditVisible(true);
  }

  async function handleChooseAvatar() {
    try {
      if (!canUploadProfileImages()) {
        toast.warning(
          "Image upload is not configured. Pick one of the preset avatars instead.",
        );
        return;
      }

      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast.warning(
          "Photo library permission is needed to update your avatar.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
        base64: true,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      setPendingAvatar(asset);
      setDraft((current) => ({
        ...current,
        avatar_url: asset.uri,
      }));
    } catch (e) {
      toast.error(e.message || "Could not choose profile image");
    }
  }

  async function handleSaveProfile() {
    const cleanUsername = draft.username.trim() || username;
    const cleanBio = (draft.bio ?? "").trim();
    let nextAvatarUrl = draft.avatar_url.trim();

    setSaving(true);
    try {
      if (pendingAvatar) {
        nextAvatarUrl = await uploadProfileImage(user.id, pendingAvatar);
      }

      const updates = {
        username: cleanUsername,
        bio: cleanBio,
      };

      if (nextAvatarUrl) {
        updates.avatar_url = nextAvatarUrl;
      }

      const updated = await api.updateProfile(user.id, updates);

      setProfile((current) => ({
        ...current,
        ...updated,
        username: updated?.username ?? cleanUsername,
        email: updated?.email ?? email,
        avatar_url: updated?.avatar_url ?? nextAvatarUrl,
        avatar_preset: updated?.avatar_preset ?? draft.avatar_preset,
        bio: updated?.bio ?? cleanBio,
      }));
      setPendingAvatar(null);
      setEditVisible(false);
      toast.success("Profile updated");
    } catch (e) {
      toast.error(e.message || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: colors.background }]}
      edges={["top"]}
    >
      <ProfileContent
        mode="self"
        colors={colors}
        profile={profile}
        stats={stats}
        email={email}
        loading={loading}
        onSettings={() => router.push("/(tabs)/profile/settings")}
        onEditAvatar={openEditor}
      />

      <Modal
        visible={editVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalOverlay}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setEditVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                Edit Profile
              </Text>
              <Pressable
                onPress={() => setEditVisible(false)}
                style={[
                  styles.closeBtn,
                  { backgroundColor: colors.surfaceElevated },
                ]}
              >
                <Ionicons name="close" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.modalAvatarWrap}>
              <Pressable
                onPress={handleChooseAvatar}
                style={styles.modalAvatarButton}
              >
                {draft.avatar_url ? (
                  <Image
                    source={{ uri: draft.avatar_url }}
                    style={styles.modalAvatarImage}
                  />
                ) : (
                  <View
                    style={[
                      styles.modalAvatarFallback,
                      { backgroundColor: draftSelectedAvatar.bg },
                    ]}
                  >
                    <Ionicons
                      name={draftSelectedAvatar.icon}
                      size={42}
                      color={draftSelectedAvatar.color}
                    />
                  </View>
                )}
                <View
                  style={[
                    styles.modalAvatarEdit,
                    { backgroundColor: colors.accent },
                  ]}
                >
                  <Ionicons name="camera" size={15} color="#fff" />
                </View>
              </Pressable>
              <Pressable
                onPress={uploadEnabled ? handleChooseAvatar : undefined}
                disabled={!uploadEnabled}
                style={({ pressed }) => [
                  styles.changePhotoBtn,
                  !uploadEnabled && { opacity: 0.5 },
                  pressed && uploadEnabled ? { opacity: 0.86 } : null,
                ]}
              >
                <Ionicons
                  name="image-outline"
                  size={15}
                  color={colors.accent}
                />
                <Text
                  style={[styles.changePhotoText, { color: colors.accent }]}
                >
                  {uploadEnabled ? "Choose image" : "Upload unavailable"}
                </Text>
              </Pressable>
            </View>
            {!uploadEnabled ? (
              <Text
                style={[styles.uploadNotice, { color: colors.textSecondary }]}
              >
                Custom avatar upload requires Supabase storage configuration.
              </Text>
            ) : null}

            <Text style={[styles.inputLabel, { color: colors.textPrimary }]}>
              Username
            </Text>
            <TextInput
              value={draft.username}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, username: value }))
              }
              placeholder="Explorer name"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { borderColor: colors.border, color: colors.textPrimary },
              ]}
              autoCapitalize="none"
            />

            <Text style={[styles.inputLabel, { color: colors.textPrimary }]}>
              Email
            </Text>
            <TextInput
              value={draft.email}
              editable={false}
              placeholder="Email"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                styles.readOnlyInput,
                { borderColor: colors.border, color: colors.textSecondary },
              ]}
            />

            <Text style={[styles.inputLabel, { color: colors.textPrimary }]}>
              Bio
            </Text>
            <TextInput
              value={draft.bio}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, bio: value }))
              }
              placeholder="Tell other explorers about yourself"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                styles.bioInput,
                { borderColor: colors.border, color: colors.textPrimary },
              ]}
              multiline
              numberOfLines={3}
              maxLength={200}
              textAlignVertical="top"
            />

            <View style={styles.avatarPresetRow}>
              {AVATAR_PRESETS.map((preset) => {
                const selected = draft.avatar_preset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() =>
                      setDraft((current) => ({
                        ...current,
                        avatar_preset: preset.id,
                        avatar_url: "",
                      }))
                    }
                    style={[
                      styles.avatarPreset,
                      {
                        backgroundColor: preset.bg,
                        borderColor: selected ? colors.accent : "transparent",
                      },
                    ]}
                  >
                    <Ionicons
                      name={preset.icon}
                      size={22}
                      color={preset.color}
                    />
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              onPress={handleSaveProfile}
              disabled={saving}
              style={({ pressed }) => [
                styles.saveBtn,
                {
                  backgroundColor: colors.accent,
                  opacity: pressed || saving ? 0.86 : 1,
                },
              ]}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveText}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    overflow: "hidden",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(26, 10, 18, 0.36)",
  },
  modalCard: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 30,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: "900",
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  modalAvatarWrap: {
    alignItems: "center",
    marginBottom: 16,
  },
  modalAvatarButton: {
    position: "relative",
    marginBottom: 10,
  },
  modalAvatarImage: {
    width: 92,
    height: 92,
    borderRadius: 46,
  },
  modalAvatarFallback: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  modalAvatarEdit: {
    position: "absolute",
    right: 0,
    bottom: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  changePhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  changePhotoText: {
    fontSize: 12,
    fontWeight: "900",
  },
  uploadNotice: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
    textAlign: "center",
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 8,
  },
  input: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 14,
    backgroundColor: "#fffdfd",
  },
  readOnlyInput: {
    backgroundColor: "#f8f1f3",
  },
  bioInput: {
    minHeight: 84,
    paddingTop: 12,
    paddingBottom: 12,
  },
  avatarPresetRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 18,
  },
  avatarPreset: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtn: {
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "900",
  },
});
