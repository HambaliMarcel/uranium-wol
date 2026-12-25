import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/button';
import { Text } from '@/components/text';
import { t } from '@/i18n';
import { PAGE, space } from '@/theme';

/** The bar on top of every screen but the first. A setup link opens the app without a screen to go back to. */
const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function Header({ title, action }: { title: string; action?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.row}>
        <IconButton icon="back" label={t.back} onPress={back} />
        <Text kind="title" accessibilityRole="header" numberOfLines={1} style={styles.title}>{title}</Text>
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: PAGE },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m },
  title: { flex: 1 },
});
