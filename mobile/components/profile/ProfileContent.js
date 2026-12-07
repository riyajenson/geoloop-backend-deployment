import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { achievements, profileStats as fallbackStats } from "../../data/appData";
import { formatDistance } from '../../lib/format';

export const AVATAR_PRESETS = [
  { id: "rocket", icon: "rocket", color: "#c0092e", bg: "#ffe5eb" },
  { id: "trail", icon: "navigate", color: "#1fb7a6", bg: "#dcfbf6" },
  { id: "star", icon: "sparkles", color: "#7c5cff", bg: "#ece7ff" },
  { id: "sun", icon: "sunny", color: "#f0a500", bg: "#fff4d5" },
];

const STAT_META = {
  Missions: { icon: "locate", bg: "#ffe1e9", color: "#c0092e" },
  Travelled: { icon: "trail-sign", bg: "#def8f5", color: "#159e94" },
  Energy: { icon: "flash", bg: "#fff3d8", color: "#e9a300" },
  Rank: { icon: "trophy", bg: "#eee8ff", color: "#6652d9" },
  Coins: { icon: "cash", bg: "#fff3d8", color: "#e9a300" },
  Friends: { icon: "people", bg: "#eee8ff", color: "#6652d9" },
};

export function formatJoinedDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function buildProfileStats(stats, mode, friendsCount) {
  if (!stats && mode === "friend" && friendsCount == null) {
    return fallbackStats;
  }

  const rows = [
    {
      id: "p1",
      label: "Missions",
      value: String(stats?.missions_completed ?? 0),
    },
    {
      id: "p2",
      label: "Travelled",
      value: formatDistance(stats?.distance_travelled),
    },
    { id: "p3", label: "Energy", value: String(stats?.energy ?? 0) },
    {
      id: "p4",
      label: "Rank",
      value: stats?.global_rank ? `#${stats.global_rank}` : "-",
    },
  ];

  if (mode === "friend") {
    rows.push({
      id: "p5",
      label: "Coins",
      value: String(stats?.coins ?? 0),
    });
    if (friendsCount != null) {
      rows.push({
        id: "p6",
        label: "Friends",
        value: String(friendsCount),
      });
    }
  }

  return rows;
}

export default function ProfileContent({
  mode = "self",
  colors,
  profile,
  stats,
  email = "",
  loading = false,
  onSettings,
  onBack,
  onEditAvatar,
  onUnfriend,
  unfriending = false,
  friendsCount,
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  const isSelf = mode === "self";
  const username = profile?.username || "Explorer";
  const level = profile?.level ?? 1;
  const xp = profile?.xp ?? 0;
  const levelStartXp = (level - 1) * 100;
  const xpWithinLevel = Math.max(0, xp - levelStartXp);
  const xpGoal = 100;
  const xpProgress = Math.min(xpWithinLevel / xpGoal, 1);
  const xpToNext = Math.max(xpGoal - xpWithinLevel, 0);
  const loopPoints = stats?.loop_points ?? 0;
  const avatarUrl = profile?.avatar_url || "";
  const avatarPreset = profile?.avatar_preset || "rocket";
  const bio = profile?.bio ?? "";
  const createdAt = profile?.created_at ?? null;
  const selectedAvatar =
    AVATAR_PRESETS.find((item) => item.id === avatarPreset) ||
    AVATAR_PRESETS[0];

  const profileStats = buildProfileStats(stats, mode, friendsCount);

  const achievementCards = useMemo(
    () =>
      achievements.map((achievement, index) => {
        const progress =
          index === 0
            ? Math.min((stats?.missions_completed ?? 0) / 1, 1)
            : index === 1
              ? Math.min((stats?.distance_travelled ?? 0) / 10000, 1) // 10 km goal; stored in metres
              : Math.min((stats?.energy ?? 0) / 200, 1);

        return {
          ...achievement,
          icon: index === 0 ? "sunny" : index === 1 ? "location" : "flame",
          color: index === 0 ? "#f0a500" : index === 1 ? "#159e94" : "#6d5ce7",
          bg: index === 0 ? "#fff1c9" : index === 1 ? "#ddf9f4" : "#eee8ff",
          progress,
        };
      }),
    [stats],
  );

  const rankLabel =
    stats?.global_rank != null ? `#${stats.global_rank} Globally` : "Explorer";

  function renderAvatar(size = 104, editable = false) {
    const radius = size / 2;
    const showImage = Boolean(avatarUrl) && !avatarFailed;

    const avatarBody = (
      <>
        {showImage ? (
          <Image
            source={{ uri: avatarUrl }}
            style={{
              width: size - 10,
              height: size - 10,
              borderRadius: radius,
            }}
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          <Ionicons
            name={selectedAvatar.icon}
            size={size * 0.42}
            color={selectedAvatar.color}
          />
        )}
        {editable && (
          <View
            style={[
              styles.avatarEditBadge,
              { backgroundColor: colors.surface },
            ]}
          >
            <Ionicons name="pencil" size={18} color={colors.textPrimary} />
          </View>
        )}
      </>
    );

    if (editable && onEditAvatar) {
      return (
        <Pressable
          onPress={onEditAvatar}
          style={[
            styles.avatar,
            {
              width: size,
              height: size,
              borderRadius: radius,
              backgroundColor: selectedAvatar.bg,
              borderColor: colors.accent,
            },
          ]}
        >
          {avatarBody}
        </Pressable>
      );
    }

    return (
      <View
        style={[
          styles.avatar,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: selectedAvatar.bg,
            borderColor: colors.accent,
          },
        ]}
      >
        {avatarBody}
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.centerContent, styles.loadingFill, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Loading profile...
        </Text>
      </View>
    );
  }

  return (
    <>
      <View style={styles.bgGlowOne} />
      <View style={styles.bgGlowTwo} />

      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: 10 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          {onBack ? (
            <Pressable onPress={onBack} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
            </Pressable>
          ) : (
            <View style={styles.headerLeft}>
              <View style={[styles.logoMark, { backgroundColor: colors.accent }]}>
                <Ionicons name="flame" size={18} color="#fff" />
              </View>
              <Text style={[styles.brand, { color: colors.accent }]}>
                GeoLoop
              </Text>
            </View>
          )}

          {isSelf && onSettings ? (
            <Pressable
              onPress={onSettings}
              style={({ pressed }) => [
                styles.settingsBtn,
                { backgroundColor: colors.surface, opacity: pressed ? 0.82 : 1 },
              ]}
            >
              <Ionicons
                name="settings-outline"
                size={21}
                color={colors.textPrimary}
              />
            </Pressable>
          ) : onBack ? (
            <View style={{ width: 38 }} />
          ) : null}
        </View>

        {onBack ? (
          <Text style={[styles.friendHeaderTitle, { color: colors.textPrimary }]}>
            {username}
          </Text>
        ) : null}

        <View
          style={[
            styles.heroCard,
            styles.softShadow,
            { backgroundColor: colors.surface, borderColor: "#ffffff" },
          ]}
        >
          <View style={styles.illustrationLayer} pointerEvents="none">
            <View style={styles.cloudOne} />
            <View style={styles.cloudTwo} />
            <View style={styles.rocketTrail} />
            <Ionicons
              name="rocket"
              size={66}
              color="#f28ba1"
              style={styles.heroRocket}
            />
            <View style={styles.mountainBack} />
            <View style={styles.mountainFront} />
          </View>

          <View style={styles.heroMain}>
            {renderAvatar(112, isSelf)}

            <View style={styles.heroInfo}>
              <Text
                style={[styles.name, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {username}
              </Text>
              <Text style={[styles.role, { color: colors.accent }]}>
                Level {level} Explorer
              </Text>
              {isSelf && !!email && (
                <Text
                  style={[styles.emailText, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {email}
                </Text>
              )}

              <View style={styles.xpRow}>
                <View
                  style={[styles.levelBadge, { borderColor: colors.accent }]}
                >
                  <Text
                    style={[styles.levelBadgeText, { color: colors.accent }]}
                  >
                    {level}
                  </Text>
                </View>
                <View style={styles.xpBlock}>
                  <Text
                    style={[styles.xpValue, { color: colors.textSecondary }]}
                  >
                    {xpWithinLevel} / {xpGoal} XP
                  </Text>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: colors.accent,
                          width: `${xpProgress * 100}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[styles.xpHint, { color: colors.textSecondary }]}
                  >
                    {xpToNext} XP to next level
                  </Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.pillRow}>
            <View style={[styles.pointsPill, styles.softInset]}>
              <Ionicons name="star" size={18} color="#1a0a12" />
              <Text style={styles.pointsText}>
                {loopPoints.toLocaleString()} Loop Points
              </Text>
            </View>
            <View style={[styles.rankPill, styles.softInset]}>
              <Ionicons name="globe-outline" size={18} color="#063d40" />
              <Text style={styles.rankText}>{rankLabel}</Text>
            </View>
          </View>
        </View>

        <View
          style={[
            styles.sectionCard,
            styles.softShadow,
            { backgroundColor: colors.surface },
          ]}
        >
          <View style={styles.sectionTitleRow}>
            <Ionicons
              name="person-circle-outline"
              size={20}
              color={colors.accent}
            />
            <Text style={[styles.sectionHeader, { color: colors.textPrimary }]}>
              About
            </Text>
          </View>
          <Text
            style={[
              styles.bioText,
              {
                color: bio
                  ? colors.textPrimary
                  : colors.textMuted,
              },
            ]}
          >
            {bio ||
              (isSelf
                ? "Tell other explorers about yourself"
                : "No bio yet")}
          </Text>
          {createdAt ? (
            <View style={styles.joinedRow}>
              <Ionicons
                name="calendar-outline"
                size={16}
                color={colors.textSecondary}
              />
              <Text
                style={[styles.joinedText, { color: colors.textSecondary }]}
              >
                Joined {formatJoinedDate(createdAt)}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.sectionCard,
            styles.softShadow,
            { backgroundColor: colors.surface },
          ]}
        >
          <View style={styles.sectionTitleRow}>
            <Ionicons name="bar-chart" size={20} color={colors.accent} />
            <Text style={[styles.sectionHeader, { color: colors.textPrimary }]}>
              Explorer Stats
            </Text>
          </View>
          <View style={styles.statsGrid}>
            {profileStats.map((stat) => {
              const meta = STAT_META[stat.label] || STAT_META.Missions;

              return (
                <View
                  key={stat.id}
                  style={[
                    styles.statCell,
                    { backgroundColor: "#fffdfd", borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.statIcon, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon} size={25} color={meta.color} />
                  </View>
                  <View style={styles.statTextBlock}>
                    <Text
                      style={[styles.statValue, { color: colors.accent }]}
                      numberOfLines={1}
                    >
                      {stat.value}
                    </Text>
                    <Text
                      style={[
                        styles.statLabel,
                        { color: colors.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {stat.label}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        <View
          style={[
            styles.achieveSection,
            styles.softShadow,
            { backgroundColor: colors.surface },
          ]}
        >
          <View style={styles.achieveHeader}>
            <View style={styles.sectionTitleRow}>
              <Ionicons name="trophy" size={20} color="#e9a300" />
              <Text
                style={[styles.sectionHeader, { color: colors.textPrimary }]}
              >
                Achievements
              </Text>
            </View>
            {isSelf ? (
              <Text style={[styles.viewAll, { color: colors.accent }]}>
                View all
              </Text>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.achievementScroller}
          >
            {achievementCards.map((achievement) => (
              <View
                key={achievement.id}
                style={[
                  styles.achieveCard,
                  { backgroundColor: "#fffdfd", borderColor: colors.border },
                ]}
              >
                <View
                  style={[
                    styles.achieveIcon,
                    { backgroundColor: achievement.bg },
                  ]}
                >
                  <Ionicons
                    name={achievement.icon}
                    size={28}
                    color={achievement.color}
                  />
                </View>
                <Text
                  style={[styles.achieveTitle, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {achievement.title}
                </Text>
                <Text
                  style={[
                    styles.achieveDetail,
                    { color: colors.textSecondary },
                  ]}
                  numberOfLines={2}
                >
                  {achievement.detail}
                </Text>
                <View style={styles.achievementProgress}>
                  <View
                    style={[
                      styles.achievementProgressFill,
                      {
                        backgroundColor: achievement.color,
                        width: `${achievement.progress * 100}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </ScrollView>
        </View>

        {!isSelf && onUnfriend ? (
          <Pressable
            onPress={onUnfriend}
            disabled={unfriending}
            style={({ pressed }) => [
              styles.unfriendBtn,
              {
                borderColor: colors.danger,
                backgroundColor: colors.pinkCard ?? "#fce7f3",
                opacity: pressed || unfriending ? 0.86 : 1,
              },
            ]}
          >
            {unfriending ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <>
                <Ionicons name="person-remove" size={18} color={colors.danger} />
                <Text style={[styles.unfriendText, { color: colors.danger }]}>
                  Unfriend
                </Text>
              </>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  centerContent: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingFill: {
    minHeight: 320,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: "600",
  },
  bgGlowOne: {
    position: "absolute",
    top: -70,
    left: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "rgba(255, 225, 232, 0.9)",
  },
  bgGlowTwo: {
    position: "absolute",
    top: 130,
    right: -95,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(214, 250, 246, 0.75)",
  },
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  friendHeaderTitle: {
    fontSize: 24,
    fontWeight: "900",
    marginTop: -10,
    marginBottom: 16,
  },
  logoMark: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#c0092e",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 6,
  },
  brand: {
    fontSize: 30,
    fontWeight: "900",
    fontStyle: "italic",
  },
  settingsBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#b42850",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 4,
  },
  softShadow: {
    shadowColor: "#b42850",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 22,
    elevation: 6,
  },
  softInset: {
    shadowColor: "#331822",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  heroCard: {
    borderRadius: 34,
    borderWidth: 1,
    padding: 18,
    marginBottom: 22,
    overflow: "hidden",
  },
  illustrationLayer: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.92,
  },
  heroRocket: {
    position: "absolute",
    right: 36,
    top: 42,
    transform: [{ rotate: "6deg" }],
  },
  rocketTrail: {
    position: "absolute",
    right: 56,
    top: 105,
    width: 20,
    height: 80,
    borderRadius: 10,
    backgroundColor: "rgba(255, 205, 214, 0.55)",
  },
  cloudOne: {
    position: "absolute",
    right: 90,
    top: 72,
    width: 84,
    height: 28,
    borderRadius: 18,
    backgroundColor: "rgba(255, 245, 247, 0.95)",
  },
  cloudTwo: {
    position: "absolute",
    right: 18,
    top: 116,
    width: 76,
    height: 22,
    borderRadius: 16,
    backgroundColor: "rgba(255, 245, 247, 0.86)",
  },
  mountainBack: {
    position: "absolute",
    right: -40,
    bottom: 78,
    width: 220,
    height: 92,
    borderTopLeftRadius: 120,
    borderTopRightRadius: 90,
    backgroundColor: "rgba(255, 205, 216, 0.75)",
    transform: [{ rotate: "-8deg" }],
  },
  mountainFront: {
    position: "absolute",
    right: -58,
    bottom: 60,
    width: 240,
    height: 86,
    borderTopLeftRadius: 110,
    borderTopRightRadius: 90,
    backgroundColor: "rgba(220, 32, 72, 0.18)",
    transform: [{ rotate: "-4deg" }],
  },
  heroMain: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
  },
  avatar: {
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  avatarEditBadge: {
    position: "absolute",
    right: -3,
    bottom: 6,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 5,
  },
  heroInfo: {
    flex: 1,
    minWidth: 0,
    paddingRight: 4,
  },
  name: {
    fontSize: 32,
    fontWeight: "900",
    marginBottom: 4,
  },
  role: {
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 6,
  },
  emailText: {
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
    marginBottom: 14,
    maxWidth: 210,
  },
  xpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  levelBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.88)",
  },
  levelBadgeText: {
    fontSize: 16,
    fontWeight: "900",
  },
  xpBlock: {
    flex: 1,
  },
  xpValue: {
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 7,
  },
  progressTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: "#f4dfe4",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  xpHint: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: 7,
  },
  pillRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 22,
  },
  pointsPill: {
    flex: 1,
    height: 54,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#fff2cc",
  },
  pointsText: {
    color: "#1a0a12",
    fontSize: 14,
    fontWeight: "900",
  },
  rankPill: {
    flex: 1,
    height: 54,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#dff9f7",
  },
  rankText: {
    color: "#063d40",
    fontSize: 14,
    fontWeight: "900",
  },
  sectionCard: {
    borderRadius: 28,
    padding: 18,
    marginBottom: 20,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sectionHeader: {
    fontSize: 20,
    fontWeight: "900",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 18,
  },
  statCell: {
    width: "47.8%",
    minHeight: 88,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
  },
  statIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
  },
  statTextBlock: {
    flex: 1,
    minWidth: 0,
  },
  statValue: {
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 5,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  achieveSection: {
    borderRadius: 28,
    paddingVertical: 18,
    marginBottom: 20,
  },
  achieveHeader: {
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  viewAll: {
    fontSize: 14,
    fontWeight: "900",
  },
  achievementScroller: {
    paddingHorizontal: 18,
    gap: 14,
  },
  achieveCard: {
    width: 160,
    minHeight: 176,
    borderRadius: 24,
    borderWidth: 1,
    padding: 14,
  },
  achieveIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  achieveTitle: {
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 6,
  },
  achieveDetail: {
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 17,
    minHeight: 34,
  },
  achievementProgress: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "#f1e5e9",
    marginTop: 14,
    overflow: "hidden",
  },
  achievementProgressFill: {
    height: "100%",
    borderRadius: 999,
  },
  bioText: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
  },
  joinedRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  joinedText: {
    fontSize: 13,
  },
  unfriendBtn: {
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 12,
  },
  unfriendText: {
    fontSize: 16,
    fontWeight: "900",
  },
});
