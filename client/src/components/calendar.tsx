import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DateStrip } from '@/components/date-strip';
import { Txt } from '@/components/txt';
import { TextButton } from '@/components/ui';
import { dateParts, formatDate } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';

type Props = { dates: string[]; selected: string; onSelect: (date: string) => void };

/** Every day at once where there's room, since a mouse can't swipe a strip. The first date must be today. */
export function Calendar(props: Props) {
  return useWide() ? <Weeks {...props} /> : <DateStrip {...props} />;
}

/** One week at a time, for panels where a whole month would push everything else down. */
export function WeekPicker(props: Props) {
  const wide = useWide();
  const [all, setAll] = useState(false);
  if (!wide) return <DateStrip {...props} />;

  // The week with the chosen day, so the choice is always in view.
  const start = Math.floor(Math.max(0, props.dates.indexOf(props.selected)) / 7) * 7;
  return (
    <View>
      <Weeks
        {...props}
        dates={all ? props.dates : props.dates.slice(start, start + 7)}
        weekdays={props.dates.slice(0, 7)}
        today={props.dates[0]}
        onSelect={(date) => {
          props.onSelect(date);
          setAll(false);
        }}
      />
      <View style={styles.more}>
        <TextButton
          label={all ? 'Fewer dates' : 'More dates'}
          hint={all ? 'Show one week' : 'Show the next 30 days'}
          onPress={() => setAll(!all)}
        />
      </View>
    </View>
  );
}

/** Weeks start on today's weekday, so there are no empty squares before it. */
function Weeks({ dates, selected, onSelect, weekdays = dates.slice(0, 7), today = dates[0] }: Props & { weekdays?: string[]; today?: string }) {
  return (
    <View style={styles.weeks}>
      {weekdays.map((date) => (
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
            {(i === 0 || day === 1) && (
              <Txt variant="small" color={color} style={styles.note}>{date === today ? 'Today' : month}</Txt>
            )}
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
  more: { alignItems: 'flex-start' },
  note: { fontSize: 12, lineHeight: 14 },
});
