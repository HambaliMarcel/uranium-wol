import { useEffect, useMemo, useState } from 'react';
import { Animated, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { uranium, type LogEntry } from 'uranium-native';

import { Card } from '@/components/card';
import { confirm } from '@/components/dialog';
import { Header } from '@/components/header';
import { Icon } from '@/components/icon';
import { Rise } from '@/components/rise';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { day, time } from '@/lib/format';
import { describe } from '@/lib/log';
import { EASE, ms, PAGE, radius, space, toneOf, useTheme } from '@/theme';

export default function Activity() {
  const insets = useSafeAreaInsets();
  const { eventCount, lastEvent } = useAppState();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read again whenever the newest entry changes
  const days = useMemo(() => byDay(uranium.getEvents()), [eventCount, lastEvent?.id, lastEvent?.code]);

  const clear = async () => {
    if (await confirm(t.confirm.clear, t.confirm.clearAction)) uranium.clearEvents();
  };

  const action = days.length > 0 && (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={clear} style={styles.clear}>
      <Text kind="label" tone="muted">{t.log.clear}</Text>
    </Pressable>
  );

  return (
    <>
      <Header title={t.log.title} action={action} />
      <FlatList
        data={days}
        keyExtractor={(entries) => String(entries[0].id)}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space.xl }]}
        ListEmptyComponent={<Empty />}
        renderItem={({ item: entries }) => (
          <View style={styles.day}>
            <Text kind="small" tone="muted" accessibilityRole="header" style={styles.heading}>{day(entries[0].id)}</Text>
            <Card>
              {entries.map((entry) => <Entry key={entry.id} entry={entry} />)}
            </Card>
          </View>
        )}
      />
    </>
  );
}

/** Newest first, one list per day. */
function byDay(entries: LogEntry[]) {
  const days: LogEntry[][] = [];
  for (const entry of entries) {
    const last = days.at(-1);
    if (last && day(last[0].id) === day(entry.id)) last.push(entry);
    else days.push([entry]);
  }
  return days;
}

/** Folds open when there is something technical to show, such as which address failed and why. After the Tool Call Card of affectUI. */
function Entry({ entry }: { entry: LogEntry }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const { icon, tone, result, by } = describe(entry);
  return (
    <Pressable
      accessibilityRole={entry.detail ? 'button' : undefined}
      accessibilityState={entry.detail ? { expanded: open } : undefined}
      disabled={!entry.detail}
      onPress={() => setOpen(!open)}
      android_ripple={{ color: theme.wash }}
      style={styles.entry}
    >
      <View style={styles.line}>
        <Icon name={icon} size={22} color={tone === 'neutral' ? theme.icon : toneOf(theme, tone).ink} />
        <View style={styles.text}>
          <Text kind="label">{result}</Text>
          <Text kind="small" tone="muted">{by}</Text>
        </View>
        <View style={styles.end}>
          <Text kind="small" tone="muted" style={styles.time}>{time(entry.id)}</Text>
          <View style={styles.arrow}>{entry.detail !== '' && <Arrow open={open} />}</View>
        </View>
      </View>
      {open && (
        <Rise from={-4} duration={ms.standard} style={[styles.detail, { backgroundColor: theme.wash }]}>
          <Text selectable kind="code" tone="muted" style={styles.code}>{entry.detail}</Text>
        </Rise>
      )}
    </Pressable>
  );
}

function Arrow({ open }: { open: boolean }) {
  const theme = useTheme();
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: ms.standard, easing: EASE, useNativeDriver: true }).start();
  }, [turn, open]);
  return (
    <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
      <Icon name="down" size={16} color={theme.faint} />
    </Animated.View>
  );
}

function Empty() {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.tile, { backgroundColor: theme.wash }]}>
        <Icon name="clock" size={24} color={theme.icon} />
      </View>
      <Text kind="label">{t.home.quiet}</Text>
      <Text kind="small" tone="muted" style={styles.about}>{t.log.empty}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  clear: { minHeight: 44, justifyContent: 'center' },
  list: { flexGrow: 1, width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: PAGE },
  day: { gap: space.s, paddingTop: space.l },
  heading: { paddingHorizontal: space.xs, fontWeight: '500' },
  entry: { paddingHorizontal: space.l, paddingVertical: space.m, gap: space.m },
  line: { flexDirection: 'row', gap: 14 },
  text: { flex: 1, gap: 1 },
  end: { flexDirection: 'row', gap: 6, alignItems: 'center', height: 22 },
  arrow: { width: 16 },
  time: { fontVariant: ['tabular-nums'] },
  detail: { padding: space.m, borderRadius: radius.small },
  code: { fontSize: 13, lineHeight: 20 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingBottom: 80 },
  tile: { width: 52, height: 52, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', marginBottom: space.m },
  about: { textAlign: 'center', maxWidth: 300 },
});
