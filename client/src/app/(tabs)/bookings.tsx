import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, Page, TextButton } from '@/components/ui';
import { cancelHold, getMyBookings, type Booking, type User } from '@/lib/api';
import { hasDirections, openDirections } from '@/lib/directions';
import { dateParts, formatCountdown, formatRupees, formatTime, formatTimeRange } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function BookingsScreen() {
  return (
    <Page>
      <Txt variant="display">My bookings</Txt>
      <RequireLogin reason="Log in to see the hours you have booked.">
        {(user) => <MyBookings key={user.id} user={user} />}
      </RequireLogin>
    </Page>
  );
}

function MyBookings({ user }: { user: User }) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, reload } = useLoad(`bookings|${user.id}`, async (signal) => {
    const bookings = await getMyBookings(signal);
    const isUpcoming = (b: Booking) =>
      (b.status === 'Confirmed' || b.status === 'Held') && Date.parse(b.endsAt) > Date.now();
    return {
      upcoming: bookings.filter(isUpcoming).reverse(), // the soonest first
      earlier: bookings.filter((b) => !isUpcoming(b)),
    };
  });

  async function cancel(booking: Booking) {
    setCancelling(true);
    setProblem(null);
    try {
      await cancelHold(booking.id);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setCancelling(false);
      reload(); // Also after a failure, because the hold may have run out.
    }
  }

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      {problem && <ErrorNote message={problem} />}
      {data.upcoming.length > 0 ? (
        <View>{data.upcoming.map((b) => <BookingRow key={b.id} booking={b} busy={cancelling} onCancel={() => cancel(b)} />)}</View>
      ) : (
        <View style={styles.empty}>
          <Txt>Nothing coming up. Pick a day and see which courts are free.</Txt>
          <Button label="Find a free court" onPress={() => router.navigate('/')} />
        </View>
      )}
      {data.earlier.length > 0 && (
        <View style={styles.earlier}>
          <Txt variant="heading">Earlier</Txt>
          <View>{data.earlier.map((b) => <BookingRow key={b.id} booking={b} />)}</View>
        </View>
      )}
    </>
  );
}

const OVER: Record<string, string> = { Cancelled: 'Cancelled', Declined: 'Declined by the futsal', Expired: 'Hold ran out' };

/** One line of the fixture list: the date, then the match. Earlier bookings have no `onCancel`, and no buttons. */
function BookingRow({ booking, busy, onCancel }: { booking: Booking; busy?: boolean; onCancel?: () => void }) {
  const router = useRouter();
  const wide = useWide();
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const holdEnds = booking.status === 'Held' && booking.holdExpiresAt ? Date.parse(booking.holdExpiresAt) : null;
  const holding = holdEnds !== null && holdEnds > now;
  const active = holding || booking.status === 'Confirmed';
  const { weekday, day, month } = dateParts(booking.startsAt);
  const what = `${formatTimeRange(booking.startsAt, booking.endsAt)} at ${booking.venueName}`;
  const color = active ? colors.ink : colors.muted;

  useEffect(() => {
    if (!holding) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [holding]);

  return (
    <View style={styles.row}>
      <View style={styles.date}>
        <Txt variant="small" color={color}>{weekday}</Txt>
        <Txt variant="figure" color={color} style={styles.day}>{day}</Txt>
        <Txt variant="small" color={color}>{month}</Txt>
      </View>
      <View style={[styles.match, wide && styles.matchWide]}>
        <Txt variant="figure" color={color} style={wide && styles.time}>{formatTimeRange(booking.startsAt, booking.endsAt)}</Txt>
        <Txt color={color} style={wide && styles.court}>{booking.courtName}, {booking.venueName}</Txt>
        <Txt color={wide ? color : colors.muted} style={wide && styles.price}>{formatRupees(booking.pricePaisa)}</Txt>
      </View>
      <View style={[styles.status, wide && styles.statusWide]}>
        {holding ? (
          <Status kind="held">
            {booking.payAtVenue ? `Waiting until ${formatTime(booking.holdExpiresAt!)}` : `Held for ${formatCountdown(holdEnds - now)}`}
          </Status>
        ) : booking.status === 'Confirmed' ? (
          <Status kind="confirmed">{booking.payAtVenue ? 'Pay at the futsal' : 'Paid'}</Status>
        ) : (
          <Status>
            {booking.refundDue ? 'Refund on its way' : booking.payAtVenue && booking.status !== 'Declined' && booking.status !== 'Cancelled' ? 'No answer in time' : (OVER[booking.status] ?? OVER.Expired)}
          </Status>
        )}
        {onCancel && hasDirections(booking) && (
          <View style={styles.actions}>
            <TextButton label="Get directions" hint={`Get directions to ${booking.venueName}`} onPress={() => openDirections(booking)} />
          </View>
        )}
        {holding && onCancel && (
          <View style={styles.actions}>
            {asking ? (
              <>
                <TextButton label="Cancel it" hint={`Yes, cancel ${what}`} disabled={busy} onPress={onCancel} />
                <TextButton label="Keep" hint={`Keep ${what}`} disabled={busy} onPress={() => setAsking(false)} />
              </>
            ) : (
              <>
                <TextButton label="Cancel" hint={`Cancel ${what}`} disabled={busy} onPress={() => setAsking(true)} />
                <TextButton
                  label={booking.payAtVenue ? 'See details' : 'Finish booking'}
                  hint={`${booking.payAtVenue ? 'See details of' : 'Finish booking'} ${what}`}
                  disabled={busy}
                  onPress={() => router.push({ pathname: '/pay/[id]', params: { id: booking.id } })}
                />
              </>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { gap: 16, alignItems: 'flex-start' },
  earlier: { gap: 4, marginTop: 12 },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 8,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  date: { width: 48, alignItems: 'center' },
  day: { fontSize: 34, lineHeight: 34 },
  matchWide: { flexDirection: 'row', alignItems: 'center', gap: 24, paddingLeft: 12 },
  time: { width: 170 },
  court: { flex: 1 },
  price: { width: 90, textAlign: 'right' },
  status: { alignItems: 'flex-end', marginLeft: 'auto' }, // Stays on the right on phones too narrow for one line.
  statusWide: { width: 190 },
  actions: { flexDirection: 'row', gap: 14, marginBottom: -10 },
  match: { flexGrow: 1, flexBasis: 140 },
});
