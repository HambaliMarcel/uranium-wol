import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { uranium, type AppState, type Command } from 'uranium-native';

import { Button } from '@/components/button';
import { confirm } from '@/components/dialog';
import { Icon, type IconName } from '@/components/icon';
import { Rise } from '@/components/rise';
import { Spinner } from '@/components/spinner';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { confirmed } from '@/lib/haptics';
import type { PcView } from '@/lib/pc-view';
import { radius, raised, space, useTheme } from '@/theme';

/** What can be done about the computer right now. Never more than one thing, or two when it is on. */
export function Controls({ view, state }: { view: PcView; state: AppState }) {
  const { settings, pc } = state;
  const ask = async (command: Command, question: string[], action: string) => {
    if (await confirm(question, action)) uranium.run(command);
  };

  switch (view.control) {
    case 'set-up':
      return <Button large kind="primary" icon="add" label={t.action.setUp} onPress={() => router.push('/settings/computer')} />;
    case 'wake':
      return <Button large kind="primary" icon="power" label={pc.problem ? t.action.again : t.action.wake} onPress={wake} />;
    case 'wifi':
      return <Button large kind="primary" icon="wifi" label={t.action.wifi} onPress={() => uranium.open('wifi')} />;
    case 'cancel':
      return <Button large kind="primary" icon="close" label={t.cancel} onPress={() => uranium.run('abort')} />;
    case 'working':
      return <Working step={view.step} done={view.screen === 'booted'} />;
    case 'power':
      return (
        <Pair
          left={{ icon: 'restart', label: t.action.restart, onPress: () => ask('restart', t.confirm.restart(settings.name), t.action.restart) }}
          right={{ icon: 'power', label: t.action.shutdown, onPress: () => ask('shutdown', t.confirm.shutdown(settings.name), t.action.shutdown) }}
        />
      );
    default:
      return null;
  }
}

function wake() {
  confirmed();
  uranium.wake();
}

/** Says which step it is at. The words roll over when that changes. After the Thinking Loader of affectUI. */
function Working({ step, done }: { step: string; done: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, raised(theme)]}>
      {done ? <Icon name="check" color={theme.accent} /> : <Spinner size={18} color={theme.accent} />}
      <Rise key={step} from={14} duration={480}>
        <Text kind="label">{step}</Text>
      </Rise>
    </View>
  );
}

type Action = { icon: IconName; label: string; onPress: () => void };

/** Two equal buttons in one sheet, so the cable still ends in the middle. */
function Pair({ left, right }: { left: Action; right: Action }) {
  const theme = useTheme();
  const half = ({ icon, label, onPress }: Action) => (
    <Pressable accessibilityRole="button" onPress={onPress} android_ripple={{ color: theme.wash }} style={styles.half}>
      <Icon name={icon} color={theme.ink} />
      <Text kind="label" style={styles.label}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.pair, raised(theme)]}>
      {half(left)}
      <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: theme.edge }} />
      {half(right)}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: 'center', minHeight: 50, borderRadius: radius.control, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 10, overflow: 'hidden' },
  pair: { minHeight: 58, borderRadius: radius.card, flexDirection: 'row', overflow: 'hidden' },
  half: { flex: 1, padding: space.s, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  label: { flexShrink: 1 },
});
