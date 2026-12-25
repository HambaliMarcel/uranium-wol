import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Header } from '@/components/header';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { PAGE, radius, space, useTheme } from '@/theme';

/** A title and what is below it. Stays readable on tablets and keeps the focused field above the keyboard. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Header title={title} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Section({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text kind="title" accessibilityRole="header">{title}</Text>
        {help && <Text kind="small" tone="muted">{help}</Text>}
      </View>
      {children}
    </View>
  );
}

/** Something to know before going on. */
export function Notice({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: theme.warnSoft }]}>
      <Icon name="alert" color={theme.warn} />
      <Text kind="small" style={styles.grow}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 20, paddingHorizontal: PAGE, paddingTop: space.s },
  section: { gap: space.l, paddingTop: space.m },
  heading: { gap: 2 },
  notice: { flexDirection: 'row', gap: space.m, padding: 14, borderRadius: radius.control },
});
