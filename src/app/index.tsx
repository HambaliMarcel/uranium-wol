import { router } from 'expo-router';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppState } from 'uranium-native';

import { Badge } from '@/components/badge';
import { IconButton } from '@/components/button';
import { Cable } from '@/components/cable';
import { Card, Row } from '@/components/card';
import { Controls } from '@/components/controls';
import { Monitor } from '@/components/monitor';
import { Rise } from '@/components/rise';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { useAppState } from '@/lib/app-state';
import { chatBadge } from '@/lib/chat-badge';
import { describe } from '@/lib/log';
import { viewOf } from '@/lib/pc-view';
import { useBeat } from '@/lib/use-beat';
import { useNow } from '@/lib/use-now';
import { useWin } from '@/lib/use-win';
import { PAGE, space } from '@/theme';

/** Belongs to the person at home: is it on, and one button. Everything else is one level down. */
export default function Home() {
  const state = useAppState();
  const { pc, settings } = state;
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const wide = window.width > window.height && window.width > 600;

  const now = useNow(pc.phase !== 'off' && pc.phase !== 'checking');
  const view = viewOf(state, now, useWin(pc.phase));
  const beat = useBeat(view.cable === 'sending');

  const heading = (
    <View accessible accessibilityLiveRegion="polite" style={[styles.heading, !wide && styles.above]}>
      <Rise key={view.word} from={16} duration={480}>
        <Text kind="display" accessibilityRole="header" style={styles.center}>{view.word}</Text>
      </Rise>
      <Text tone="muted" style={[styles.center, styles.detail, !wide && styles.steady]}>{view.detail}</Text>
    </View>
  );
  const size = Math.min(wide ? window.height * 0.62 : Math.min(window.width * 0.66, window.height * 0.34), 300);
  const monitor = <Monitor view={view} width={size} now={now} until={pc.until} expectedMs={pc.expectedMs} beat={beat} />;
  const controls = <View style={styles.controls}><Controls view={view} state={state} /></View>;

  return (
    <ScrollView
      overScrollMode="never"
      contentContainerStyle={[
        styles.page,
        { maxWidth: wide ? 960 : 600 },
        { paddingTop: insets.top, paddingBottom: insets.bottom + PAGE, paddingLeft: insets.left + PAGE, paddingRight: insets.right + PAGE },
      ]}
    >
      <View style={styles.bar}>
        <Text kind="title" numberOfLines={1} style={styles.name}>{settings.name}</Text>
        <IconButton icon="settings" label={t.settings} onPress={() => router.push('/settings')} />
      </View>
      {wide ? (
        <View style={styles.wide}>
          <View style={styles.side}>{monitor}</View>
          <View style={[styles.side, styles.stack]}>
            {heading}
            {controls}
            <Status state={state} />
          </View>
        </View>
      ) : (
        <>
          <View style={styles.stage}>
            {heading}
            {monitor}
            <Cable state={view.cable} beat={beat} />
            {controls}
          </View>
          <Status state={state} />
        </>
      )}
    </ScrollView>
  );
}

/** What happened last, and whether WhatsApp is listening. */
function Status({ state: { chat, access, lastEvent } }: { state: AppState }) {
  const last = lastEvent && describe(lastEvent);
  const listening = chat.state !== 'off';
  return (
    <Card>
      <Row
        icon={last ? last.icon : 'clock'}
        tone={last ? last.tone : 'neutral'}
        title={last ? last.result : t.home.quiet}
        detail={last?.brief}
        onPress={() => router.push('/activity')}
      />
      {listening && <Row icon="chat" title={t.whatsapp.title} right={<Badge {...chatBadge(chat.state)} />} onPress={() => router.push('/settings/whatsapp')} />}
      {listening && !(access.battery && access.notifications) && (
        <Row icon="shield" tone="warn" title={t.home.access} detail={t.home.accessDetail} onPress={() => router.push('/settings/access')} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, width: '100%', alignSelf: 'center' },
  bar: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m },
  name: { flex: 1 },
  stage: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingTop: space.m, paddingBottom: space.xl },
  heading: { alignItems: 'center', gap: space.xs },
  above: { paddingBottom: 28 },
  center: { textAlign: 'center' },
  detail: { maxWidth: 320 },
  /** Two lines, so the computer stays where it is when a longer text comes. */
  steady: { minHeight: 48 },
  controls: { alignSelf: 'stretch', width: '100%', maxWidth: 420, minHeight: 58, marginHorizontal: 'auto' },
  wide: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.xl },
  side: { flex: 1, alignItems: 'center' },
  stack: { alignItems: 'stretch', gap: space.l },
});
