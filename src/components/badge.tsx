import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { loop } from '@/lib/loop';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE, toneOf, useTheme, type Tone } from '@/theme';

type Props = { label: string; tone?: Tone; /** Something is running or being waited for. */ live?: boolean };

/** The one place in a list where a state gets its colour. */
export function Badge({ label, tone = 'neutral', live = false }: Props) {
  const { ink, soft } = toneOf(useTheme(), tone);
  return (
    <View style={[styles.badge, { backgroundColor: soft }]}>
      <Dot color={ink} live={live} />
      <Text kind="badge" numberOfLines={1} style={{ color: ink }}>{label}</Text>
    </View>
  );
}

/** A soft halo grows out of the dot while it is live. */
export function Dot({ color, live = false, size = 6 }: { color: string; live?: boolean; size?: number }) {
  const reduceMotion = useReduceMotion();
  const [halo] = useState(() => new Animated.Value(0));
  const pulsing = live && !reduceMotion;

  useEffect(() => {
    if (pulsing) return loop(halo, 1, 1800, EASE);
  }, [halo, pulsing]);

  const shape = { width: size, height: size, borderRadius: size, backgroundColor: color };
  return (
    <View style={shape}>
      {pulsing && (
        <Animated.View
          style={[
            shape,
            {
              opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
              transform: [{ scale: halo.interpolate({ inputRange: [0, 1], outputRange: [1, 3] }) }],
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 26, paddingLeft: 8, paddingRight: 9, borderRadius: 7 },
});
