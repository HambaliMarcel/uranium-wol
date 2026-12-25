import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Switch } from '@/components/switch';
import { Text } from '@/components/text';
import { radius, raised, space, toneOf, useTheme, type Tone } from '@/theme';

/** A white sheet with its rows divided by hairlines. */
export function Card({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, raised(theme)]}>
      {Children.toArray(children).map((row, index) => (
        <Fragment key={isValidElement(row) ? row.key : index}>
          {index > 0 && <View style={[styles.line, { backgroundColor: theme.line }]} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  detail?: string;
  icon?: IconName;
  /** Colours the icon. */
  tone?: Tone;
  onPress?: () => void;
  right?: ReactNode;
  /** At the end of a row that leads somewhere. */
  arrow?: IconName;
};

export function Row({ title, detail, icon, tone = 'neutral', onPress, right, arrow = 'chevron' }: RowProps) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} android_ripple={{ color: theme.wash }} style={styles.row}>
      {icon && <Icon name={icon} size={22} color={tone === 'neutral' ? theme.icon : toneOf(theme, tone).ink} />}
      <View style={styles.text}>
        <Text kind="label">{title}</Text>
        {detail ? <Text kind="small" tone="muted">{detail}</Text> : null}
      </View>
      {right}
      {onPress && <Icon name={arrow} size={18} color={theme.faint} />}
    </Pressable>
  );
}

type ToggleProps = { title: string; detail?: string; value: boolean; onChange: (value: boolean) => void };

export function ToggleRow({ title, detail, value, onChange }: ToggleProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      accessibilityHint={detail}
      onPress={() => onChange(!value)}
      android_ripple={{ color: theme.wash }}
      style={[styles.row, styles.toggle]}
    >
      <View style={styles.text}>
        <Text kind="label">{title}</Text>
        {detail ? <Text kind="small" tone="muted">{detail}</Text> : null}
      </View>
      <Switch on={value} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Ripples ignore rounded corners unless a parent clips them
  card: { borderRadius: radius.card, overflow: 'hidden' },
  line: { height: StyleSheet.hairlineWidth },
  row: { minHeight: 64, paddingHorizontal: space.l, paddingVertical: space.m, flexDirection: 'row', alignItems: 'center', gap: 14 },
  toggle: { alignItems: 'flex-start' },
  text: { flex: 1, gap: 1 },
});
