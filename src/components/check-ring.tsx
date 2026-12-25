import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE } from '@/theme';

const Tick = Animated.createAnimatedComponent(Path);
const LENGTH = 20;

/** A filled ring that pops, then draws its tick. */
export function CheckRing({ size, color, ink }: { size: number; color: string; ink: string }) {
  const reduceMotion = useReduceMotion();
  const [pop] = useState(() => new Animated.Value(0));
  const [draw] = useState(() => new Animated.Value(LENGTH));

  useEffect(() => {
    Animated.timing(pop, { toValue: 1, duration: reduceMotion ? 0 : 420, easing: Easing.bezier(0.34, 1.56, 0.64, 1), useNativeDriver: true }).start();
    Animated.timing(draw, { toValue: 0, delay: reduceMotion ? 0 : 140, duration: reduceMotion ? 0 : 420, easing: EASE, useNativeDriver: false }).start();
  }, [pop, draw, reduceMotion]);

  return (
    <Animated.View
      style={[styles.ring, { width: size, height: size, borderRadius: size, backgroundColor: color, opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}
    >
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
        <Tick d="M5 13L9.5 17.5L19 7" stroke={ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={LENGTH} strokeDashoffset={draw} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ ring: { alignItems: 'center', justifyContent: 'center' } });
