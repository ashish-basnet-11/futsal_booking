import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { dateParts, formatDate } from '@/lib/format';
import { colors } from '@/lib/theme';

/** A row of days to choose from. The first date must be today. */
export function DateStrip(props: { dates: string[]; selected: string; onSelect: (date: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
      {props.dates.map((date, i) => {
        const { weekday, day, month } = dateParts(date);
        const active = date === props.selected;
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={formatDate(date)}
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            onPress={() => props.onSelect(date)}
            style={[styles.date, active && styles.dateActive]}>
            <Text style={[styles.small, active && styles.onPitch]}>{i === 0 ? 'Today' : weekday}</Text>
            <Text style={[styles.day, active && styles.onPitch]}>{day}</Text>
            <Text style={[styles.small, active && styles.onPitch]}>{month}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  dates: { gap: 8 },
  date: {
    width: 60,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
  },
  dateActive: { backgroundColor: colors.pitch, borderColor: colors.pitch },
  small: { color: colors.muted, fontSize: 13 },
  day: { color: colors.text, fontSize: 20, fontWeight: '800' },
  onPitch: { color: '#FFFFFF' },
});
