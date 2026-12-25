import { useState } from 'react';
import { Animated } from 'react-native';

import { EASE, ms } from '@/theme';

/** A control gives way a little while a finger is on it. */
export function usePress() {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (toValue: number) => Animated.timing(scale, { toValue, duration: ms.quick, easing: EASE, useNativeDriver: true }).start();
  return { style: { transform: [{ scale }] }, onPressIn: () => to(0.97), onPressOut: () => to(1) };
}
