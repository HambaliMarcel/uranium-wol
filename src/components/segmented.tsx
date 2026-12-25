import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE, radius, raised, space, useTheme } from '@/theme';

type Props = { options: string[]; selected: number; onSelect: (index: number) => void };

/** A tray with a raised pill that slides to the chosen option. */
export function Segmented({ options, selected, onSelect }: Props) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const [at] = useState(() => new Animated.Value(selected));
  const step = (width - 2 * PAD) / options.length;

  useEffect(() => {
    Animated.timing(at, { toValue: selected, duration: reduceMotion ? 0 : 260, easing: EASE, useNativeDriver: true }).start();
  }, [at, selected, reduceMotion]);

  return (
    <View accessibilityRole="tablist" onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={[styles.tray, { backgroundColor: theme.wash }]}>
      {width > 0 && <Animated.View style={[styles.pill, raised(theme), { width: step, transform: [{ translateX: Animated.multiply(at, step) }] }]} />}
      {options.map((option, index) => (
        <Pressable key={option} hitSlop={PAD} accessibilityRole="tab" accessibilityState={{ selected: index === selected }} onPress={() => onSelect(index)} style={styles.option}>
          <Text kind="label" tone={index === selected ? 'ink' : 'muted'} style={styles.label}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const PAD = 3;

const styles = StyleSheet.create({
  tray: { flexDirection: 'row', padding: PAD, borderRadius: radius.control },
  pill: { position: 'absolute', top: PAD, bottom: PAD, left: PAD, borderRadius: radius.control - PAD },
  option: { flex: 1, minHeight: 44, paddingHorizontal: space.s, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, textAlign: 'center' },
});
