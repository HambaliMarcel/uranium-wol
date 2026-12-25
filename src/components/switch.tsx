import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE, useTheme } from '@/theme';

/** Only the picture. The row around it takes the tap and tells screen readers about it. */
export function Switch({ on }: { on: boolean }) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const [at] = useState(() => new Animated.Value(on ? 1 : 0));

  useEffect(() => {
    Animated.timing(at, { toValue: on ? 1 : 0, duration: reduceMotion ? 0 : 260, easing: EASE, useNativeDriver: true }).start();
  }, [at, on, reduceMotion]);

  return (
    <View style={[styles.track, { backgroundColor: theme.edge }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.primary, opacity: at }]} />
      <Animated.View
        style={[styles.thumb, { backgroundColor: on ? theme.onPrimary : '#FFFFFF', transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }] }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 44, height: 26, borderRadius: 13, padding: 2, overflow: 'hidden' },
  thumb: { width: 22, height: 22, borderRadius: 11, boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.18)' },
});
