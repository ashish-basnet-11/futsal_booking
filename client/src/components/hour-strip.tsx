import { Pressable, StyleSheet, View } from 'react-native';

import { Strip } from '@/components/strip';
import { Txt } from '@/components/txt';
import { formatTime } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';

/** Hours to choose from, all in view on wide screens. Null means any time. */
export function HourStrip(props: { hours: number[]; selected: number | null; onSelect: (hour: number | null) => void }) {
  const wide = useWide();
  const place = props.selected === null ? 0 : props.hours.indexOf(props.selected);
  const hours = [null, ...props.hours].map((hour) => {
    const active = hour === props.selected;
    const button = (
      <Pressable
        key={hour ?? 'any'}
        accessibilityRole="button"
        accessibilityLabel={hour === null ? 'Any time' : undefined}
        accessibilityState={{ selected: active }}
        aria-pressed={active}
        onPress={() => props.onSelect(hour)}
        style={[styles.hour, hour === null && styles.any, wide && styles.small, active && styles.active]}>
        <Txt variant="strong" color={active ? colors.chalk : colors.ink}>
          {hour === null ? (wide ? 'Any' : 'Any time') : formatTime(`${hour}:00`)}
        </Txt>
      </Pressable>
    );
    return wide ? <View key={hour ?? 'any'} style={styles.cell}>{button}</View> : button;
  });
  if (wide) return <View style={styles.grid}>{hours}</View>;
  return (
    // Coming back to the list shows the chosen hour, instead of the start of the day.
    <Strip label="hours" gap={GAP} startAt={place > 0 ? ANY + place * (HOUR + GAP) - HOUR : 0}>{hours}</Strip>
  );
}

const ANY = 100;
const HOUR = 74;
const GAP = 6;

const styles = StyleSheet.create({
  hour: {
    width: HOUR,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.chalk,
  },
  any: { width: ANY },
  // Six to a row, so a full day takes three rows. The padding makes the gaps.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -GAP / 2, maxWidth: 420 },
  cell: { width: `${100 / 6}%`, padding: GAP / 2 },
  small: { width: '100%', minHeight: 40 },
  active: { backgroundColor: colors.ink, borderColor: colors.ink },
});
