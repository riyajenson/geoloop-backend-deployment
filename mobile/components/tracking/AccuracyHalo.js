import React, { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';
import { Circle } from 'react-native-maps';
import { useTheme } from '../../context/ThemeContext';

const MIN_RADIUS = 5;
const MAX_RADIUS = 50;

export default function AccuracyHalo({ coordinate, accuracyM }) {
  const { colors } = useTheme();
  const animValue = useRef(new Animated.Value(0.6)).current;
  const [strokeOpacity, setStrokeOpacity] = useState(0.6);

  useEffect(() => {
    // Drive strokeOpacity via a listener since react-native-maps Circle
    // doesn't accept Animated values directly.
    const listenerId = animValue.addListener(({ value }) => setStrokeOpacity(value));

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(animValue, { toValue: 0.15, duration: 750, useNativeDriver: false }),
        Animated.timing(animValue, { toValue: 0.6,  duration: 750, useNativeDriver: false }),
      ])
    );
    pulse.start();

    return () => {
      pulse.stop();
      animValue.removeListener(listenerId);
    };
  }, []);

  if (!coordinate) return null;

  const radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, accuracyM ?? MAX_RADIUS));

  return (
    <Circle
      center={coordinate}
      radius={radius}
      fillColor={`${colors.accent}14`}
      strokeColor={colors.accent}
      strokeWidth={1.5}
      strokeOpacity={strokeOpacity}
    />
  );
}
