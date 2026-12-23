import { Pressable, StyleSheet } from 'react-native';

import { Strip } from '@/components/strip';
import { Txt } from '@/components/txt';
import { formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';

/** Hours to choose from. Null means any time. */
export function HourStrip(props: { hours: number[]; selected: number | null; onSelect: (hour: number | null) => void }) {
  const place = props.selected === null ? 0 : props.hours.indexOf(props.selected);
  return (
    // Coming back to the list shows the chosen hour, instead of the start of the day.
    <Strip label="hours" gap={GAP} startAt={place > 0 ? ANY + place * (HOUR + GAP) - HOUR : 0}>
      {[null, ...props.hours].map((hour) => {
        const active = hour === props.selected;
        return (
          <Pressable
            key={hour ?? 'any'}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            onPress={() => props.onSelect(hour)}
            style={[styles.hour, hour === null && styles.any, active && styles.active]}>
            <Txt variant="strong" color={active ? colors.chalk : colors.ink}>
              {hour === null ? 'Any time' : formatTime(`${hour}:00`)}
            </Txt>
          </Pressable>
        );
      })}
    </Strip>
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
  active: { backgroundColor: colors.ink, borderColor: colors.ink },
});
