import { Animated, Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Spinner } from '@/components/spinner';
import { Text } from '@/components/text';
import { usePress } from '@/lib/use-press';
import { radius, raised, space, useTheme } from '@/theme';

type Props = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  /** One primary button per screen. */
  kind?: 'primary' | 'secondary' | 'danger';
  large?: boolean;
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ label, onPress, icon, kind = 'secondary', large = false, busy = false, disabled = false }: Props) {
  const theme = useTheme();
  const { style, ...press } = usePress();
  const look = {
    primary: { box: { backgroundColor: theme.primary }, ink: theme.onPrimary },
    secondary: { box: raised(theme), ink: theme.ink },
    danger: { box: { backgroundColor: theme.dangerSoft }, ink: theme.danger },
  }[kind];

  return (
    <Animated.View style={style}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: disabled || busy, busy }}
        disabled={disabled || busy}
        onPress={onPress}
        {...press}
        style={[styles.button, look.box, large && styles.large, disabled && styles.disabled]}
      >
        {busy ? <Spinner size={18} color={look.ink} /> : icon && <Icon name={icon} color={look.ink} />}
        <Text kind="label" style={[styles.label, { color: look.ink }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

/** A square button that is only an icon. */
export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const theme = useTheme();
  const { style, ...press } = usePress();
  return (
    <Animated.View style={style}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} {...press} style={[styles.square, raised(theme)]}>
        <Icon name={icon} color={theme.ink} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radius.control,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  large: { minHeight: 58, borderRadius: radius.card },
  disabled: { opacity: 0.45 },
  label: { flexShrink: 1, textAlign: 'center' },
  square: { width: 42, height: 42, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
