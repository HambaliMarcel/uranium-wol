import { useEffect, useState, type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE, ms } from '@/theme';

type Props = { children: ReactNode; from?: number; duration?: number; style?: StyleProp<ViewStyle> };

/** New content settles in from a few points below. Give it a `key` to play it again. */
export function Rise({ children, from = 6, duration = ms.calm, style }: Props) {
  const reduceMotion = useReduceMotion();
  const [at] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(at, { toValue: 1, duration: reduceMotion ? 0 : duration, easing: EASE, useNativeDriver: true }).start();
  }, [at, duration, reduceMotion]);
  return (
    <Animated.View style={[style, { opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}
