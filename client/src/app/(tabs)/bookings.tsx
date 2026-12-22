import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, Page } from '@/components/ui';
import { getMyBookings, type Booking, type User } from '@/lib/api';
import { dateParts, formatCountdown, formatRupees, formatTimeRange } from '@/lib/format';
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
  const { data, error, reload } = useLoad(`bookings|${user.id}`, async (signal) => {
    const bookings = await getMyBookings(signal);
    const isUpcoming = (b: Booking) =>
      (b.status === 'Confirmed' || b.status === 'Held') && Date.parse(b.endsAt) > Date.now();
    return {
      upcoming: bookings.filter(isUpcoming).reverse(), // the soonest first
      earlier: bookings.filter((b) => !isUpcoming(b)),
    };
  });

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      {data.upcoming.length > 0 ? (
        <View>{data.upcoming.map((b) => <BookingRow key={b.id} booking={b} />)}</View>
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

/** One line of the fixture list: the date, then the match. */
function BookingRow({ booking }: { booking: Booking }) {
  const wide = useWide();
  const [now, setNow] = useState(() => Date.now());
  const holdEnds = booking.status === 'Held' && booking.holdExpiresAt ? Date.parse(booking.holdExpiresAt) : null;
  const holding = holdEnds !== null && holdEnds > now;
  const active = holding || booking.status === 'Confirmed';
  const { weekday, day, month } = dateParts(booking.startsAt);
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
      <View style={wide && styles.status}>
        {holding ? (
          <Status kind="held">Held for {formatCountdown(holdEnds - now)}</Status>
        ) : booking.status === 'Confirmed' ? (
          <Status kind="confirmed">Confirmed</Status>
        ) : (
          <Status>{booking.status === 'Cancelled' ? 'Cancelled' : 'Hold ran out'}</Status>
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
  status: { width: 150, alignItems: 'flex-end' },
  match: { flexGrow: 1, flexBasis: 140 },
});
