import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import type { CourtSchedule, FreeSlot, ScheduledBooking } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';

/**
 * One court's day for its owner. Free hours are turf, as players see them, and can be chosen to block.
 * Hours that are taken say who has them.
 */
export function OwnerDay(props: {
  court: CourtSchedule;
  isChosen: (slot: FreeSlot) => boolean;
  disabled: boolean;
  onToggle: (slot: FreeSlot) => void;
  onOpen: (block: ScheduledBooking) => void;
}) {
  const { bookings, freeSlots } = props.court;
  const hours = [
    ...bookings.map((booking) => ({ startsAt: booking.startsAt, booking, slot: undefined })),
    ...freeSlots.map((slot) => ({ startsAt: slot.startsAt, booking: undefined, slot })),
  ].sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  return (
    <View style={styles.day}>
      {hours.map(({ startsAt, booking, slot }, i) =>
        booking ? (
          <TakenHour key={booking.id} booking={booking} disabled={props.disabled} onOpen={() => props.onOpen(booking)} />
        ) : (
          <FreeHour
            key={startsAt}
            slot={slot}
            odd={i % 2 === 1}
            chosen={props.isChosen(slot)}
            disabled={props.disabled}
            label={`${props.court.name}, ${formatTime(startsAt)}, free`}
            onPress={() => props.onToggle(slot)}
          />
        ),
      )}
    </View>
  );
}

type FreeHourProps = { slot: FreeSlot; odd: boolean; chosen: boolean; disabled: boolean; label: string; onPress: () => void };

function FreeHour({ slot, odd, chosen, disabled, label, onPress }: FreeHourProps) {
  const color = chosen ? colors.ink : colors.chalk;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: chosen, disabled }}
      aria-checked={chosen}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.hour,
        { backgroundColor: chosen ? colors.bib : odd ? colors.turfAlt : colors.turf },
        pressed && styles.pressed,
      ]}>
      <Txt variant="figure" color={color} style={styles.time}>{formatTime(slot.startsAt)}</Txt>
      <Txt variant={chosen ? 'strong' : 'body'} color={color} style={styles.who}>{chosen ? 'Chosen' : 'Free'}</Txt>
      <Txt color={color}>{formatRupees(slot.pricePaisa)}</Txt>
    </Pressable>
  );
}

function TakenHour({ booking, disabled, onOpen }: { booking: ScheduledBooking; disabled: boolean; onOpen: () => void }) {
  // Asked twice, because opening an hour that was sold by phone would let someone book it again.
  const [asking, setAsking] = useState(false);
  const time = formatTime(booking.startsAt);
  const blocked = booking.status === 'Blocked';
  return (
    <View style={[styles.hour, styles.taken, blocked && styles.blocked]}>
      <Txt variant="figure" style={styles.time}>{time}</Txt>
      <View style={styles.who}>
        <Txt variant="strong">{asking ? 'Let players book it?' : blocked ? (booking.note ?? 'Blocked') : booking.playerName}</Txt>
        {!blocked && <Txt variant="small" color={colors.muted}>{formatRupees(booking.pricePaisa)}</Txt>}
        {blocked && booking.note && !asking && <Txt variant="small" color={colors.muted}>Blocked</Txt>}
      </View>
      {booking.status === 'Confirmed' ? (
        <Status kind="confirmed">Confirmed</Status>
      ) : booking.status === 'Held' ? (
        <Status kind="held">Not paid yet</Status>
      ) : asking ? (
        <>
          <TextButton label="Yes" hint={`Open ${time} for players`} disabled={disabled} onPress={onOpen} />
          <TextButton label="No" hint={`Keep ${time} blocked`} disabled={disabled} onPress={() => setAsking(false)} />
        </>
      ) : (
        <TextButton label="Open" hint={`Open ${time} again`} disabled={disabled} onPress={() => setAsking(true)} />
      )}
    </View>
  );
}

function TextButton(props: { label: string; hint: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.hint}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [styles.textButton, (pressed || props.disabled) && styles.pressed]}>
      <Txt variant="strong" color={colors.turf}>{props.label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  day: { borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  hour: { minHeight: 52, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  taken: { backgroundColor: colors.chalk, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.line },
  blocked: { backgroundColor: colors.worn },
  time: { width: 72 },
  who: { flex: 1, minWidth: 0 },
  textButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
