import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { encode } from 'uqr';

import { radius, space, useTheme } from '@/theme';

/** Black on white in both themes, because scanners expect it. */
export const Qr = memo(function Qr({ text, size, label }: { text: string; size: number; label: string }) {
  const theme = useTheme();
  const { data } = encode(text, { ecc: 'L', border: 0 });
  const cell = Math.floor(size / data.length);
  const side = cell * data.length;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[styles.paper, { borderColor: theme.line }]}>
      <Svg width={side} height={side} viewBox={`0 0 ${data.length} ${data.length}`}>
        <Path d={outline(data)} fill="#000000" />
      </Svg>
    </View>
  );
});

/** One box for every run of dark modules. */
const outline = (rows: boolean[][]) =>
  rows
    .flatMap((row, y) => [...row.map((dark) => (dark ? '1' : '0')).join('').matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
    .join('');

const styles = StyleSheet.create({
  paper: { alignSelf: 'center', padding: space.l, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, backgroundColor: '#FFFFFF' },
});
