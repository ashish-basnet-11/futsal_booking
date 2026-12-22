import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { Txt } from '@/components/txt';
import { dateParts, formatDate } from '@/lib/format';
import { colors, thinScroll, useWide } from '@/lib/theme';

/** A row of days to choose from. The first date must be today. */
export function DateStrip(props: { dates: string[]; selected: string; onSelect: (date: string) => void }) {
  const wide = useWide(); // A mouse needs the scroll bar.
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={wide} style={[styles.strip, thinScroll]} contentContainerStyle={styles.dates}>
      {props.dates.map((date, i) => {
        const { weekday, day, month } = dateParts(date);
        const active = date === props.selected;
        const color = active ? colors.chalk : colors.ink;
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={formatDate(date)}
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            onPress={() => props.onSelect(date)}
            style={[styles.date, active && styles.active]}>
            <Txt variant="small" color={color}>{i === 0 ? 'Today' : weekday}</Txt>
            <Txt variant="figure" color={color} style={styles.day}>{day}</Txt>
            {/* The month only matters where it changes. */}
            <Txt variant="small" color={color}>{i === 0 || day === 1 || active ? month : ' '}</Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  dates: { gap: 4 },
  date: { width: 58, paddingVertical: 8, borderRadius: 6, alignItems: 'center' },
  active: { backgroundColor: colors.ink },
  day: { fontSize: 28, lineHeight: 30 },
});
