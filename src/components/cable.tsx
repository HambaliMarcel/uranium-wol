import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { Icon } from '@/components/icon';
import type { PcView } from '@/lib/pc-view';
import { raised, useTheme } from '@/theme';

const PULSES = [0, 1, 2];
const PULSE = 26;
/** Shares of one beat: how long a pulse travels, and how far the next one is behind. */
const TRAVEL = 0.34;
const GAP = 0.13;
/** When the pulses reach the computer. */
export const ARRIVAL = PULSES.map((pulse) => pulse * GAP + TRAVEL);

/** Runs from the button up to the computer. While the signal goes out, light travels along it. After Integration Beam of affectUI. */
export function Cable({ state, beat }: { state: PcView['cable']; beat: Animated.Value }) {
  const theme = useTheme();
  const [height, setHeight] = useState(0);
  const cut = state === 'cut';
  return (
    <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)} style={styles.cable}>
      {state !== 'none' && height > 0 && (
        <Svg width={2} height={height}>
          <Line x1={1} x2={1} y1={0} y2={height} stroke={cut ? theme.faint : theme.edge} strokeWidth={1.5} strokeDasharray={cut ? '2 5' : undefined} strokeLinecap="round" />
        </Svg>
      )}
      {cut && (
        <View style={[styles.node, raised(theme)]}>
          <Icon name="wifiOff" size={18} color={theme.muted} />
        </View>
      )}
      {state === 'sending' && height > 0 && (
        <View style={[StyleSheet.absoluteFill, styles.lane]}>
          {PULSES.map((pulse) => (
            <Animated.View
              key={pulse}
              style={[
                styles.pulse,
                { backgroundImage: `linear-gradient(to top, transparent, ${theme.accent})`, transform: [{ translateY: beat.interpolate(travel(pulse, height)) }] },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/** From below the button to behind the computer, slow at both ends. */
function travel(pulse: number, height: number) {
  const start = pulse * GAP;
  const [from, to] = [height, -PULSE];
  const steps = [0, 0.15, 0.5, 0.85, 1];
  return {
    inputRange: [-1, ...[0, 0.25, 0.5, 0.75, 1].map((share) => start + share * TRAVEL), 2],
    outputRange: [from, ...steps.map((share) => from + share * (to - from)), to],
  };
}

const styles = StyleSheet.create({
  cable: { flexGrow: 1, minHeight: 44, maxHeight: 96, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  node: { position: 'absolute', width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  lane: { alignItems: 'center', overflow: 'hidden' },
  pulse: { position: 'absolute', top: 0, width: 3, height: PULSE, borderRadius: 2 },
});
