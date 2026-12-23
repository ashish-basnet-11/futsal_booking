import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import { TextButton } from '@/components/ui';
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
  onAccept: (booking: ScheduledBooking) => void;
  onDecline: (booking: ScheduledBooking) => void;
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
          booking.payAtVenue ? (
            <PayingHere
              key={booking.id}
              booking={booking}
              disabled={props.disabled}
              onAccept={() => props.onAccept(booking)}
              onDecline={() => props.onDecline(booking)}
            />
          ) : (
            <TakenHour key={booking.id} booking={booking} disabled={props.disabled} onOpen={() => props.onOpen(booking)} />
          )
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
        <Status kind="confirmed">Paid online</Status>
      ) : booking.status === 'Held' ? (
        <Status kind="held">Paying now</Status>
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

/** A player who pays at the futsal: waiting for an answer, or accepted. */
function PayingHere(props: { booking: ScheduledBooking; disabled: boolean; onAccept: () => void; onDecline: () => void }) {
  const { booking, disabled } = props;
  const [asking, setAsking] = useState(false);
  const [opened] = useState(() => Date.now());
  const accepted = booking.status === 'Confirmed';
  const over = Date.parse(booking.endsAt) <= opened;
  const who = `${booking.playerName} at ${formatTime(booking.startsAt)}`;
  return (
    <View style={[styles.hour, styles.taken, styles.tall]}>
      <Txt variant="figure" style={styles.time}>{formatTime(booking.startsAt)}</Txt>
      <View style={styles.who}>
        <View style={styles.heading}>
          <Txt variant="strong" style={styles.who}>{booking.playerName}</Txt>
          <Status kind={accepted ? 'confirmed' : 'held'}>{accepted ? 'Accepted' : 'Waiting for you'}</Status>
        </View>
        <Txt variant="small" color={colors.muted}>{booking.playerPhone}</Txt>
        <Txt variant="small" color={colors.muted}>{formatRupees(booking.pricePaisa)} at the futsal</Txt>
        {!over && (
          <View style={styles.answers}>
            {!accepted ? (
              <>
                <TextButton label="Accept" hint={`Accept ${who}`} disabled={disabled} onPress={props.onAccept} />
                <TextButton label="Decline" hint={`Decline ${who}`} disabled={disabled} onPress={props.onDecline} />
              </>
            ) : asking ? (
              <>
                <TextButton label="Cancel it" hint={`Yes, cancel ${who}`} disabled={disabled} onPress={props.onDecline} />
                <TextButton label="Keep" hint={`Keep ${who}`} disabled={disabled} onPress={() => setAsking(false)} />
              </>
            ) : (
              <TextButton label="Cancel" hint={`Cancel ${who}`} disabled={disabled} onPress={() => setAsking(true)} />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  day: { borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  hour: { minHeight: 52, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  taken: { backgroundColor: colors.chalk, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.line },
  blocked: { backgroundColor: colors.worn },
  time: { width: 72 },
  who: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  tall: { alignItems: 'flex-start', paddingTop: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  answers: { flexDirection: 'row', gap: 16 },
});
