import { Pressable, StyleSheet, View } from 'react-native';

import { DateStrip } from '@/components/date-strip';
import { Txt } from '@/components/txt';
import { dateParts, formatDate } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';

type Props = { dates: string[]; selected: string; onSelect: (date: string) => void };

/** Every day at once where there's room, since a mouse can't swipe a strip. The first date must be today. */
export function Calendar(props: Props) {
  return useWide() ? <Weeks {...props} /> : <DateStrip {...props} />;
}

/** Weeks start on today's weekday, so there are no empty squares before it. */
function Weeks({ dates, selected, onSelect }: Props) {
  return (
    <View style={styles.weeks}>
      {dates.slice(0, 7).map((date) => (
        <View key={date} style={styles.square}>
          <Txt variant="small" color={colors.muted}>{dateParts(date).weekday}</Txt>
        </View>
      ))}
      {dates.map((date, i) => {
        const { day, month } = dateParts(date);
        const active = date === selected;
        const color = active ? colors.chalk : colors.ink;
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityLabel={formatDate(date)}
            accessibilityState={{ selected: active }}
            aria-pressed={active}
            onPress={() => onSelect(date)}
            style={[styles.square, styles.date, active && styles.active]}>
            <Txt variant="figure" color={color}>{day}</Txt>
            {(i === 0 || day === 1) && <Txt variant="small" color={color} style={styles.note}>{i === 0 ? 'Today' : month}</Txt>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  weeks: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: 420, rowGap: 2 },
  square: { width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center' },
  date: { height: 48, borderRadius: 6 },
  active: { backgroundColor: colors.ink },
  note: { fontSize: 12, lineHeight: 14 },
});
