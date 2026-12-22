import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';

const STEP = 30;
const LAST = 23 * 60 + 30;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;

/** Picks a time in half-hour steps. Works the same on web and phones, with "18:00:00" style values. */
export function TimeStepper(props: { label: string; value: string; onChange: (time: string) => void }) {
  const minutes = toMinutes(props.value);
  const step = (sign: 1 | -1) => props.onChange(toTime(Math.min(LAST, Math.max(0, minutes + sign * STEP))));
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{props.label}</Text>
      <View style={styles.row}>
        <StepButton sign="−" label={`${props.label}: earlier`} disabled={minutes <= 0} onPress={() => step(-1)} />
        <Text aria-live="polite" style={styles.time}>{formatTime(props.value)}</Text>
        <StepButton sign="+" label={`${props.label}: later`} disabled={minutes >= LAST} onPress={() => step(1)} />
      </View>
    </View>
  );
}

function StepButton(props: { sign: string; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [styles.step, (pressed || props.disabled) && styles.dimmed]}>
      <Text style={styles.sign}>{props.sign}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, flexGrow: 1, flexBasis: 150 },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.muted,
    backgroundColor: colors.card,
  },
  step: { width: 44, height: 46, alignItems: 'center', justifyContent: 'center' },
  sign: { color: colors.pitch, fontSize: 24, fontWeight: '700' },
  dimmed: { opacity: 0.35 },
  time: { color: colors.text, fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
