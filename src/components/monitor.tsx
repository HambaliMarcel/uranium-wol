import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Dot } from '@/components/badge';
import { ARRIVAL } from '@/components/cable';
import { CheckRing } from '@/components/check-ring';
import { Icon } from '@/components/icon';
import { Rise } from '@/components/rise';
import { Spinner } from '@/components/spinner';
import { Text } from '@/components/text';
import { clock, wallClock } from '@/lib/format';
import type { PcView } from '@/lib/pc-view';
import { useReduceMotion } from '@/lib/use-reduce-motion';
import { EASE, ms, radius, raised, useTheme, type Theme } from '@/theme';

/** The screen is always dark until the computer is on, in both themes. */
const glow = { ink: 'rgba(255, 255, 255, 0.92)', muted: 'rgba(255, 255, 255, 0.64)', track: 'rgba(255, 255, 255, 0.16)', bar: '#4FB0FE' };

type Props = {
  view: PcView;
  width: number;
  now: number;
  /** When the countdown ends. */
  until: number;
  expectedMs: number;
  beat: Animated.Value;
};

/** The computer. Its screen shows what the real one is doing: dark, starting, or on. */
export function Monitor({ view, width, now, until, expectedMs, beat }: Props) {
  const theme = useTheme();
  const { screen } = view;
  const lit = screen === 'clock' || screen === 'count';
  const missing = screen === 'add';
  const booting = screen === 'boot' || screen === 'booted';

  const picture = () => {
    switch (screen) {
      case 'busy':
        return <Spinner size={26} color={glow.muted} />;
      case 'sent':
        return <CheckRing size={44} color={glow.bar} ink="#0A2540" />;
      case 'alert':
        return <Icon name="alert" size={36} color="#F2B84B" />;
      case 'add':
        return <Icon name="add" size={32} color={theme.icon} />;
      case 'clock':
      case 'count':
        return (
          <Text kind="display" allowFontScaling={false} style={[styles.digits, styles.time, { fontSize: width * 0.15, lineHeight: width * 0.19, color: theme.litInk }]}>
            {screen === 'clock' ? wallClock(now) : clock(until - now)}
          </Text>
        );
      default:
        return null;
    }
  };

  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={styles.computer}>
      <View style={{ width, height: Math.round(width * 0.64) }}>
        {screen === 'boot' && <Arrival beat={beat} color={theme.accentSoft} />}
        <View style={[styles.body, missing ? [styles.missing, { borderColor: theme.faint }] : [raised(theme), styles.lifted]]}>
          <View style={[styles.screen, !missing && { backgroundColor: theme.lit }]}>
            {!missing && <Dark on={!lit} color={theme.dark} />}
            {booting ? (
              <Boot since={view.bootedFrom} expectedMs={expectedMs} done={screen === 'booted'} elapsed={clock(now - view.bootedFrom)} />
            ) : (
              <Rise key={screen} style={styles.center}>{picture()}</Rise>
            )}
          </View>
          <View style={styles.chin}>
            <Dot size={5} live={booting} color={ledOf(theme, screen)} />
          </View>
        </View>
      </View>
      <View style={[styles.neck, { width: width * 0.15, backgroundColor: theme.stand, borderColor: theme.line }]} />
      <View style={[styles.foot, { width: width * 0.36, backgroundColor: theme.stand, borderColor: theme.line }]} />
    </View>
  );
}

const ledOf = (theme: Theme, screen: PcView['screen']) =>
  ({ clock: '#2FB264', count: '#2FB264', booted: '#2FB264', boot: theme.accent, busy: theme.accent, sent: theme.accent, alert: '#E8A33D', dark: theme.faint, add: 'transparent' })[screen];

/** A spinner over a bar, paced by how long this computer usually takes. Only its answer fills the bar. */
function Boot({ since, expectedMs, done, elapsed }: { since: number; expectedMs: number; done: boolean; elapsed: string }) {
  const [level] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (done) {
      Animated.timing(level, { toValue: 1, duration: ms.calm, easing: EASE, useNativeDriver: true }).start();
      return;
    }
    const passed = Date.now() - since;
    level.setValue(Math.min((passed / expectedMs) * 0.9, 0.9));
    const filling = Animated.sequence([
      Animated.timing(level, { toValue: 0.9, duration: Math.max(expectedMs - passed, 0), easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(level, { toValue: 0.97, duration: expectedMs * 2, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]);
    filling.start();
    return () => filling.stop();
  }, [level, since, expectedMs, done]);

  return (
    <View style={styles.boot}>
      <View style={styles.sign}>{done ? <CheckRing size={36} color={glow.bar} ink="#0A2540" /> : <Spinner size={30} color={glow.ink} />}</View>
      <View style={[styles.track, { backgroundColor: glow.track }]}>
        <Animated.View style={[styles.bar, { backgroundColor: glow.bar, transform: [{ scaleX: level }] }]} />
      </View>
      <Text kind="badge" allowFontScaling={false} style={[styles.digits, { color: glow.muted }]}>{elapsed}</Text>
    </View>
  );
}

/** Covers the lit screen until the computer is on. */
function Dark({ on, color }: { on: boolean; color: string }) {
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(on ? 1 : 0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: on ? 1 : 0, duration: reduceMotion ? 0 : ms.slow, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [opacity, on, reduceMotion]);
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity }]} />;
}

/** A ring around the computer each time the light gets there. */
function Arrival({ beat, color }: { beat: Animated.Value; color: string }) {
  const [first, , last] = ARRIVAL;
  return (
    <Animated.View
      style={[styles.arrival, { borderColor: color, opacity: beat.interpolate({ inputRange: [0, first - 0.04, first + 0.04, last, 1], outputRange: [0, 0, 1, 1, 0] }) }]}
    />
  );
}

const BEZEL = 7;

const styles = StyleSheet.create({
  computer: { alignItems: 'center' },
  body: { flex: 1, borderRadius: radius.card, paddingTop: BEZEL, paddingHorizontal: BEZEL },
  lifted: { boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.06), 0 14px 28px -14px rgba(0, 0, 0, 0.22)' },
  missing: { borderWidth: 1.5, borderStyle: 'dashed' },
  screen: { flex: 1, borderRadius: radius.card - BEZEL, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chin: { height: 16, alignItems: 'center', justifyContent: 'center' },
  neck: { height: 16, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth },
  foot: { height: 6, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth },
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  sign: { height: 36, justifyContent: 'center' },
  track: { width: '46%', height: 4, borderRadius: 2, overflow: 'hidden' },
  bar: { flex: 1, borderRadius: 2, transformOrigin: 'left' },
  digits: { fontVariant: ['tabular-nums'] },
  time: { fontWeight: '500' },
  arrival: { position: 'absolute', top: -5, right: -5, bottom: -5, left: -5, borderRadius: radius.card + 5, borderWidth: 5 },
});
