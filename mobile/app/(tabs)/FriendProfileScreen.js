import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import ProfileContent from "../../components/profile/ProfileContent";
import { useTheme } from "../../context/ThemeContext";
import { useToast } from "../../context/ToastContext";
import * as api from "../../api";

function resolveParam(value) {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function FriendProfileScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const toast = useToast();
  const params = useLocalSearchParams();

  const userId = resolveParam(params.userId);
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [friendsCount, setFriendsCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unfriending, setUnfriending] = useState(false);

  const toastRef = useRef(toast);
  toastRef.current = toast;

  const goToFriends = useCallback(() => {
    router.replace("/(tabs)/FriendsScreen");
  }, [router]);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      toastRef.current.error("Invalid profile");
      goToFriends();
      return;
    }

    setLoading(true);
    try {
      const data = await api.getFriendProfile(userId);
      setProfile(data);
      setStats(data.stats ?? null);
      setFriendsCount(data.friends_count ?? null);
    } catch (err) {
      toastRef.current.error(err.message || "Could not load friend profile");
      goToFriends();
    } finally {
      setLoading(false);
    }
  }, [userId, goToFriends]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  function handleUnfriendPress() {
    Alert.alert(
      "Unfriend",
      `Remove ${profile?.username || "this user"} from your friends?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Unfriend",
          style: "destructive",
          onPress: confirmUnfriend,
        },
      ],
    );
  }

  async function confirmUnfriend() {
    setUnfriending(true);
    try {
      await api.unfriendFriend(userId);
      toast.success("Friend removed");
      goToFriends();
    } catch (err) {
      toast.error(err.message || "Failed to unfriend");
    } finally {
      setUnfriending(false);
    }
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background, overflow: "hidden" }}
      edges={["top"]}
    >
      <ProfileContent
        mode="friend"
        colors={colors}
        profile={profile}
        stats={stats}
        friendsCount={friendsCount}
        loading={loading}
        onBack={goToFriends}
        onUnfriend={handleUnfriendPress}
        unfriending={unfriending}
      />
    </SafeAreaView>
  );
}
