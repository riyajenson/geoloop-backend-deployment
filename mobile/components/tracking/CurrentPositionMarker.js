import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../context/ThemeContext';

export default function CurrentPositionMarker({ coordinate, heading }) {
  const { colors } = useTheme();

  if (!coordinate) return null;

  return (
    <Marker coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }} flat tracksViewChanges={false}>
      <View style={[styles.outer, { borderColor: colors.accent }]}>
        <View style={[styles.inner, { backgroundColor: colors.accent }]}>
          <Ionicons
            name="arrow-up"
            size={14}
            color="#fff"
            style={{ transform: [{ rotate: `${heading}deg` }] }}
          />
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  inner: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
