import { Link } from 'expo-router';
import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { Txt } from '@/components/txt';
import type { Court, Slot } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import type { Offer } from '@/lib/futsals';
import { colors, useWide } from '@/lib/theme';

export type Choice = { courtId: string; slot: Slot };

/** Every free hour at one futsal, court by court. */
export function OfferDetails(props: { offer: Offer; date: string; choice?: Choice; onChoose: (choice: Choice) => void }) {
  return props.offer.courts.map(({ court, slots }) => (
    <CourtHours
      key={court.id}
      court={court}
      date={props.date}
      slots={slots.filter((s) => s.available)}
      chosen={props.choice?.courtId === court.id ? props.choice.slot.startsAt : undefined}
      onChoose={(slot) => props.onChoose({ courtId: court.id, slot })}
    />
  ));
}

function CourtHours(props: { court: Court; date: string; slots: Slot[]; chosen?: string; onChoose: (slot: Slot) => void }) {
  const { court, slots, chosen } = props;
  const wide = useWide();
  const strip = useRef<ScrollViewInstance>(null);
  const start = slots.findIndex((s) => s.startsAt === chosen);

  const hour = (slot: Slot) => {
    const active = slot.startsAt === chosen;
    const color = active ? colors.ink : colors.chalk;
    return (
      <Pressable
        key={slot.startsAt}
        accessibilityRole="button"
        accessibilityLabel={`${court.name}, ${formatTime(slot.startsAt)}, ${formatRupees(slot.pricePaisa)}`}
        accessibilityState={{ selected: active }}
        aria-pressed={active}
        onPress={() => props.onChoose(slot)}
        style={[styles.slot, wide && styles.fill, active && styles.active]}>
        <Txt variant="figure" color={color}>{formatTime(slot.startsAt)}</Txt>
        <Txt variant="small" color={color}>{formatRupees(slot.pricePaisa)}</Txt>
      </Pressable>
    );
  };

  return (
    <View style={styles.court}>
      <View style={styles.heading}>
        <Txt variant="heading">{court.name}</Txt>
        <Link href={{ pathname: '/court/[id]', params: { id: court.id, date: props.date } }} style={styles.link}>
          <Txt variant="strong" color={colors.turf} style={styles.linkText}>See the whole day</Txt>
        </Link>
      </View>
      {slots.length === 0 ? (
        <Txt color={colors.muted}>Nothing free this day.</Txt>
      ) : wide ? (
        <View style={styles.grid}>
          {slots.map((slot) => <View key={slot.startsAt} style={styles.cell}>{hour(slot)}</View>)}
        </View>
      ) : (
        <ScrollView
          ref={strip}
          horizontal
          showsHorizontalScrollIndicator={false}
          // Opens at the hour picked before, instead of at the start of the day.
          onLayout={() => start > 0 && strip.current?.scrollTo({ x: (start - 1) * (SLOT + GAP), animated: false })}
          contentContainerStyle={styles.slots}>
          {slots.map(hour)}
        </ScrollView>
      )}
    </View>
  );
}

const SLOT = 88;
const GAP = 4;

const styles = StyleSheet.create({
  court: { gap: 8 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  link: { paddingVertical: 10 },
  linkText: { textDecorationLine: 'underline' },
  slots: { gap: GAP },
  // Four to a row. The cells' padding makes the gaps, and the margin lines the edges up with the heading.
  grid: { flexDirection: 'row', flexWrap: 'wrap', margin: -GAP / 2, maxWidth: 420 },
  cell: { width: '25%', padding: GAP / 2 },
  fill: { width: '100%' },
  slot: { width: SLOT, paddingVertical: 8, borderRadius: 6, alignItems: 'center', backgroundColor: colors.turf },
  active: { backgroundColor: colors.bib },
});
