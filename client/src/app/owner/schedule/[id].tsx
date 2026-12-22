import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Calendar } from '@/components/calendar';
import { RequireLogin } from '@/components/require-login';
import { Status } from '@/components/status';
import { Txt } from '@/components/txt';
import { ErrorNote, Loading, Page, columns } from '@/components/ui';
import { getSchedule, type CourtSchedule, type User } from '@/lib/api';
import { formatDate, formatRupees, formatTimeRange, upcomingDates } from '@/lib/format';
import { colors, sticky, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function ScheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Page>
      <RequireLogin reason="Log in to see your futsal's bookings.">
        {(user) => <Schedule key={`${user.id}|${id}`} venueId={id} user={user} />}
      </RequireLogin>
    </Page>
  );
}

function Schedule({ venueId, user }: { venueId: string; user: User }) {
  const wide = useWide();
  const [dates] = useState(() => upcomingDates(31));
  const [date, setDate] = useState(dates[0]);
  const { data: courts, error, reload } = useLoad(`schedule|${user.id}|${venueId}|${date}`, (signal) =>
    getSchedule(venueId, date, signal),
  );

  return (
    <View style={[styles.day, wide && columns.row]}>
      <View style={[styles.day, wide && [columns.side, sticky]]}>
        <View>
          <Txt variant="display">{date === dates[0] ? 'Today' : formatDate(date)}</Txt>
          <Txt color={colors.muted}>{courts ? daySummary(courts) : ' '}</Txt>
        </View>
        <Calendar dates={dates} selected={date} onSelect={setDate} />
      </View>
      <View style={wide && columns.main}>
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : !courts ? (
          <Loading />
        ) : courts.length === 0 ? (
          <Txt>Add a court to start taking bookings.</Txt>
        ) : (
          <View style={[styles.courts, wide && styles.courtsWide]}>
            {courts.map((court) => (
              <View key={court.id} style={wide && styles.half}>
                <Txt variant="heading">{court.name}</Txt>
                {court.bookings.length === 0 && <Txt color={colors.muted}>No bookings</Txt>}
                {court.bookings.map((booking) => (
                  <View key={booking.id} style={styles.booking}>
                    <View style={styles.bookingText}>
                      <Txt variant="figure">{formatTimeRange(booking.startsAt, booking.endsAt)}</Txt>
                      <Txt>{booking.playerName}</Txt>
                      <Txt color={colors.muted}>{formatRupees(booking.pricePaisa)}</Txt>
                    </View>
                    {booking.status === 'Confirmed' ? (
                      <Status kind="confirmed">Confirmed</Status>
                    ) : (
                      <Status kind="held">Not paid yet</Status>
                    )}
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** Only confirmed bookings count as income, because a hold can still run out. */
function daySummary(courts: CourtSchedule[]) {
  const confirmed = courts.flatMap((c) => c.bookings).filter((b) => b.status === 'Confirmed');
  if (confirmed.length === 0) return 'No confirmed bookings';
  const total = confirmed.reduce((sum, b) => sum + b.pricePaisa, 0);
  return `${confirmed.length} confirmed ${confirmed.length === 1 ? 'booking' : 'bookings'}, ${formatRupees(total)}`;
}

const styles = StyleSheet.create({
  day: { gap: 20 },
  courts: { gap: 28 },
  courtsWide: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 32 },
  half: { flexGrow: 1, flexBasis: 280 },
  booking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  bookingText: { flex: 1 },
});
