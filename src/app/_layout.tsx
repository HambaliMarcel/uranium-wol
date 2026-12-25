import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { Dialog } from '@/components/dialog';
import { useAppFonts } from '@/lib/fonts';
import { useTheme } from '@/theme';

export default function Layout() {
  const theme = useTheme();
  const ready = useAppFonts();
  if (!ready) return null;
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.ground } }} />
      <Dialog />
    </>
  );
}
