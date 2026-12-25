import { Text as NativeText, type TextProps } from 'react-native';

import { type, useTheme, type Theme } from '@/theme';

type Props = TextProps & { kind?: keyof typeof type; tone?: keyof Theme };

export function Text({ kind = 'body', tone = 'ink', style, ...props }: Props) {
  const theme = useTheme();
  // Every text here is short. Balanced lines keep a last word from standing alone.
  return <NativeText textBreakStrategy="balanced" {...props} style={[type[kind], { color: theme[tone] }, style]} />;
}
