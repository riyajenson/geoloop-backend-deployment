import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

function formatSplitTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function SplitToast({ split }) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, []);

  return (
    <Animated.View style={[styles.container, { backgroundColor: colors.surface, opacity }]}>
      <View style={[styles.kmBadge, { backgroundColor: colors.accent }]}>
        <Text style={styles.kmText}>{split.km} KM</Text>
      </View>
      <View style={styles.info}>
        <Text style={[styles.time, { color: colors.textPrimary }]}>
          {formatSplitTime(split.splitSeconds)}
        </Text>
        {split.elevationGainMetres > 0 && (
          <Text style={[styles.elevation, { color: colors.textMuted }]}>
            ↑ {split.elevationGainMetres} m
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8,
  },
  kmBadge: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  kmText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  info: {
    gap: 2,
  },
  time: {
    fontSize: 20,
    fontWeight: '800',
  },
  elevation: {
    fontSize: 12,
    fontWeight: '600',
  },
});
