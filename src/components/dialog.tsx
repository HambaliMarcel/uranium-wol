import { useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Rise } from '@/components/rise';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { radius, raised, space, useTheme } from '@/theme';

type Question = { title: string; message: string; action: string; answer: (yes: boolean) => void };

let question: Question | null = null;
let changed = () => {};

function set(next: Question | null) {
  question = next;
  changed();
}

function subscribe(listener: () => void) {
  changed = listener;
  return () => {
    changed = () => {};
  };
}

/** Asks before something that cannot be taken back. Resolves to false when the person backs out. */
export const confirm = ([title, message]: string[], action: string) =>
  new Promise<boolean>((answer) => set({ title, message, action, answer }));

/** Shows what `confirm` asks. Sits once at the root of the app. */
export function Dialog() {
  const theme = useTheme();
  const open = useSyncExternalStore(subscribe, () => question, () => question);
  if (!open) return null;

  const close = (yes: boolean) => {
    set(null);
    open.answer(yes);
  };

  return (
    <Modal transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => close(false)}>
      <View style={[styles.layer, { backgroundColor: theme.scrim }]}>
        <Pressable accessibilityLabel={t.cancel} onPress={() => close(false)} style={StyleSheet.absoluteFill} />
        <Rise from={12} style={[styles.sheet, raised(theme), styles.lifted]}>
          <View accessibilityRole="alert" style={styles.text}>
            <Text kind="title">{open.title}</Text>
            <Text tone="muted">{open.message}</Text>
          </View>
          <View style={styles.actions}>
            <View style={styles.action}><Button label={t.cancel} onPress={() => close(false)} /></View>
            <View style={styles.action}><Button kind="danger" label={open.action} onPress={() => close(true)} /></View>
          </View>
        </Rise>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: { flex: 1, padding: space.xl, alignItems: 'center', justifyContent: 'center' },
  sheet: { width: '100%', maxWidth: 380, borderRadius: radius.dialog, padding: 20, gap: 20 },
  lifted: { boxShadow: '0 4px 12px -4px rgba(0, 0, 0, 0.08), 0 24px 48px -12px rgba(0, 0, 0, 0.24)' },
  text: { gap: 6 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
