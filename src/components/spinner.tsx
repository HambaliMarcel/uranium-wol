import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type ColorValue } from 'react-native';

import { loop } from '@/lib/loop';
import { useReduceMotion } from '@/lib/use-reduce-motion';

const RAYS = [0, 1, 2, 3, 4, 5, 6, 7];
const DIM = 0.2;

/** Eight rays that light up one after another. After the Thinking Loader of affectUI. */
export function Spinner({ size = 20, color }: { size?: number; color: ColorValue }) {
  const reduceMotion = useReduceMotion();
  const [turn] = useState(() => new Animated.Value(0));

  // It still turns with reduced motion, because it is the only sign that something is going on
  useEffect(() => loop(turn, 8, reduceMotion ? 2400 : 800), [turn, reduceMotion]);

  return (
    <View style={{ width: size, height: size }}>
      {RAYS.map((ray) => (
        <View key={ray} style={[StyleSheet.absoluteFill, styles.ray, { transform: [{ rotate: `${ray * 45}deg` }] }]}>
          <Animated.View
            style={{ width: size * 0.09, height: size * 0.27, borderRadius: size, backgroundColor: color, opacity: turn.interpolate(fade(ray)) }}
          />
        </View>
      ))}
    </View>
  );
}

/** Bright when its turn comes, then fading for the rest of the round. */
function fade(ray: number) {
  const ends = DIM + ((1 - DIM) * ray) / 8;
  return ray === 0
    ? { inputRange: [0, 8], outputRange: [1, DIM] }
    : { inputRange: [0, ray - 0.01, ray, 8], outputRange: [ends, DIM, 1, ends] };
}

const styles = StyleSheet.create({ ray: { alignItems: 'center' } });
