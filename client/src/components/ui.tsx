import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/lib/theme';

/** Keeps content readable on wide screens and full width on phones. */
export function Column({ children }: { children: ReactNode }) {
  return <View style={styles.column}>{children}</View>;
}

export function Button({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || busy) && styles.dimmed]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" color={colors.pitch} size="large" style={styles.loading} />;
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.error}>
      <Text style={styles.errorText}>{message}</Text>
      {onRetry && <Button label="Try again" onPress={onRetry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 16, gap: 16 },
  button: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: colors.ball,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: colors.pitchDark, fontSize: 16, fontWeight: '700' },
  dimmed: { opacity: 0.6 },
  loading: { marginVertical: 48 },
  error: { backgroundColor: colors.dangerPage, borderRadius: 10, padding: 16, gap: 12, alignItems: 'flex-start' },
  errorText: { color: colors.danger, fontSize: 16, lineHeight: 22 },
});
