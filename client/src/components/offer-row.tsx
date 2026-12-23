import { Pressable, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/photos';
import { Txt } from '@/components/txt';
import { formatRupees, formatTime } from '@/lib/format';
import { formatDistance, type Offer } from '@/lib/futsals';
import { colors } from '@/lib/theme';

/** One futsal in the list: where it is, what's free and what it costs. */
export function OfferRow({ offer, hour, onPress }: { offer: Offer; hour: number | null; onPress: () => void }) {
  const { venue, matches, km, ready } = offer;
  const price = matches[0]?.slot.pricePaisa;
  const dearest = matches.at(-1)?.slot.pricePaisa;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Cover photoIds={venue.photoIds} />
      <View style={styles.about}>
        <Txt variant="figure">{venue.name}</Txt>
        <Txt variant="small" color={colors.muted}>
          {venue.address}{km !== null && `, ${formatDistance(km)}`}
        </Txt>
        <Txt variant="small" color={price === undefined ? colors.muted : colors.turf}>
          {ready ? summary(offer, hour) : ' '}
        </Txt>
      </View>
      {price !== undefined && (
        <View style={styles.price}>
          {price !== dearest && <Txt variant="small" color={colors.muted}>from</Txt>}
          <Txt variant="figure">{formatRupees(price)}</Txt>
        </View>
      )}
    </Pressable>
  );
}

function summary({ matches }: Offer, hour: number | null) {
  if (hour === null) {
    if (matches.length === 0) return 'Nothing free this day';
    const first = matches.reduce((a, b) => (a.slot.startsAt < b.slot.startsAt ? a : b));
    return `Free from ${formatTime(first.slot.startsAt)}`;
  }
  const time = formatTime(matches[0]?.slot.startsAt ?? `${hour}:00`);
  const courts = new Set(matches.map((m) => m.courtId)).size;
  if (courts === 0) return `Nothing free at ${time}`;
  return `${courts} ${courts === 1 ? 'court' : 'courts'} free at ${time}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  pressed: { opacity: 0.6 },
  about: { flex: 1, minWidth: 0 },
  price: { alignItems: 'flex-end' },
});
