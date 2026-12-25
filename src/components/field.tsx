import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Text } from '@/components/text';
import { radius, raised, space, type, useTheme } from '@/theme';

type Props = Omit<TextInputProps, 'style' | 'value' | 'onChange' | 'onChangeText'> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  error?: string;
  /** For addresses and codes, where 0 and O must not look alike. */
  code?: boolean;
};

const plain = { autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off', spellCheck: false } as const;

export function Field({ label, value, onChange, help, error, code = false, ...input }: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text kind="small" style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? help}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        cursorColor={theme.accent}
        selectionColor={theme.accentSoft}
        placeholderTextColor={theme.muted}
        {...(code && plain)}
        {...input}
        style={[
          code ? type.code : type.body,
          raised(theme),
          styles.input,
          input.multiline && styles.multiline,
          { color: theme.ink, borderColor: error ? theme.danger : focused ? theme.ink : theme.edge },
        ]}
      />
      {(error ?? help) ? (
        <Text kind="small" tone={error ? 'danger' : 'muted'} accessibilityLiveRegion={error ? 'polite' : 'none'}>{error ?? help}</Text>
      ) : null}
    </View>
  );
}

/** A short value on the right of its name, for a list of them in a card. */
export function FieldRow({ label, value, onChange, ...input }: Omit<Props, 'help' | 'error' | 'code' | 'multiline'>) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.row, focused && { backgroundColor: theme.wash }]}>
      <Text kind="label" style={styles.name}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        cursorColor={theme.accent}
        selectionColor={theme.accentSoft}
        {...plain}
        {...input}
        style={[type.code, styles.value, { color: theme.ink }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontWeight: '500' },
  input: { minHeight: 50, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: 14, paddingVertical: space.m },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
  row: { minHeight: 56, paddingLeft: space.l, flexDirection: 'row', alignItems: 'center', gap: space.m },
  name: { flexShrink: 1 },
  value: { flex: 1, minWidth: 96, minHeight: 56, paddingRight: space.l, paddingVertical: space.s, textAlign: 'right' },
});
