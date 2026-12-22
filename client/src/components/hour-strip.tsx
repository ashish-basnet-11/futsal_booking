import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, type ScrollViewInstance } from 'react-native';

import { Txt } from '@/components/txt';
import { formatTime } from '@/lib/format';
import { colors, thinScroll, useWide } from '@/lib/theme';

/** Hours to choose from. Null means any time. */
export function HourStrip(props: { hours: number[]; selected: number | null; onSelect: (hour: number | null) => void }) {
  const wide = useWide(); // A mouse needs the scroll bar.
  const strip = useRef<ScrollViewInstance>(null);
  const place = props.selected === null ? 0 : props.hours.indexOf(props.selected);
  return (
    <ScrollView
      ref={strip}
      horizontal
      showsHorizontalScrollIndicator={wide}
      // Coming back to the list shows the chosen hour, instead of the start of the day.
      onLayout={() => place > 0 && strip.current?.scrollTo({ x: ANY + place * (HOUR + GAP) - HOUR, animated: false })}
      style={[styles.strip, thinScroll]}
      contentContainerStyle={styles.hours}>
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
    </ScrollView>
  );
}

const ANY = 100;
const HOUR = 74;
const GAP = 6;

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  hours: { gap: GAP },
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
