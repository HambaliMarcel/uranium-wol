import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';
import { radius, raised, STRONG, useTheme } from '@/theme';

/** "ABCD-1234" in one cell per character, the way WhatsApp asks for it. */
export function PairingCode({ code }: { code: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityLabel={code.split('').join(' ')} style={styles.code}>
      {code.split('').map((character, index) =>
        character === '-' ? (
          <View key={index} style={[styles.dash, { backgroundColor: theme.faint }]} />
        ) : (
          <View key={index} style={[styles.cell, raised(theme), { borderColor: theme.edge }]}>
            <Text kind="code" allowFontScaling={false} style={styles.character}>{character}</Text>
          </View>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  code: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cell: { flex: 1, height: 50, borderRadius: radius.small, alignItems: 'center', justifyContent: 'center' },
  character: { fontSize: 20, lineHeight: 26, fontWeight: STRONG },
  dash: { width: 8, height: 1.5, borderRadius: 1 },
});
