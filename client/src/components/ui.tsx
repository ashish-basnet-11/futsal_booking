import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Txt } from '@/components/txt';
import { colors, fonts, PAGE_WIDTH, steadyScroll, useWide } from '@/lib/theme';

/** A scrolling screen. Narrow keeps forms readable; otherwise content may use two columns on wide screens. */
export function Page({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  const wide = useWide();
  return (
    <ScrollView style={steadyScroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={[styles.column, wide && styles.columnWide, narrow && styles.narrow]}>{children}</View>
    </ScrollView>
  );
}

/** For wide screens: two columns side by side, and `sticky` can keep the shorter one in view. */
export const columns = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 48 },
  main: { flex: 1, minWidth: 0 },
  side: { width: 360 },
});

type ButtonProps = { label: string; onPress: () => void; busy?: boolean };

export const Button = (props: ButtonProps) => <BaseButton {...props} />;
export const SecondaryButton = (props: ButtonProps) => <BaseButton {...props} secondary />;

function BaseButton({ label, onPress, busy, secondary }: ButtonProps & { secondary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondary, (pressed || busy) && styles.dimmed]}>
      <Txt variant="strong">{label}</Txt>
    </Pressable>
  );
}

/** A quiet action inside a row. `hint` says what it does for people who can't see the row. */
export function TextButton(props: { label: string; hint: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.hint}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [styles.textButton, (pressed || props.disabled) && styles.dimmed]}>
      <Txt variant="strong" color={colors.turf}>{props.label}</Txt>
    </Pressable>
  );
}

export function Field({ label, ...input }: { label: string } & ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Txt variant="strong">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, input.multiline && styles.multiline, focused && styles.inputFocused]}
        {...input}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" color={colors.turf} size="large" style={styles.loading} />;
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <Txt color={colors.danger}>{message}</Txt>
      {onRetry && <SecondaryButton label="Try again" onPress={onRetry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: PAGE_WIDTH, alignSelf: 'center', padding: 16, paddingBottom: 40, gap: 20 },
  columnWide: { paddingHorizontal: 32, paddingTop: 32, gap: 28 },
  narrow: { maxWidth: 520 },
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 6,
    backgroundColor: colors.bib,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: 'transparent',
  },
  dimmed: { opacity: 0.6 },
  textButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 6 },
  input: {
    minHeight: 50,
    // The border grows by 1 on focus, and the padding gives it back so the text doesn't move.
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.muted,
    backgroundColor: colors.chalk,
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 17,
  },
  multiline: { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' },
  inputFocused: { borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 13 },
  loading: { marginVertical: 48 },
  error: { backgroundColor: colors.dangerPage, borderRadius: 6, padding: 16, gap: 12, alignItems: 'flex-start' },
});
