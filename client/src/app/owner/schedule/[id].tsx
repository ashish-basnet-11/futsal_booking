import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { DateStrip } from '@/components/date-strip';
import { RequireLogin } from '@/components/require-login';
import { Column, ErrorNote, Loading } from '@/components/ui';
import { getSchedule, type User } from '@/lib/api';
import { formatDate, formatRupees, formatTime, upcomingDates } from '@/lib/format';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function ScheduleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <ScrollView>
      <Column>
        <RequireLogin reason="Log in to see your futsal's bookings.">
          {(user) => <Schedule key={`${user.id}|${id}`} venueId={id} user={user} />}
        </RequireLogin>
      </Column>
    </ScrollView>
  );
}

function Schedule({ venueId, user }: { venueId: string; user: User }) {
  const [dates] = useState(() => upcomingDates(31));
  const [date, setDate] = useState(dates[0]);
  const { data: courts, error, reload } = useLoad(`schedule|${user.id}|${venueId}|${date}`, (signal) =>
    getSchedule(venueId, date, signal),
  );

  return (
    <>
      <DateStrip dates={dates} selected={date} onSelect={setDate} />
      <Text accessibilityRole="header" style={styles.title}>{formatDate(date)}</Text>
      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : !courts ? (
        <Loading />
      ) : courts.length === 0 ? (
        <Text style={styles.muted}>Add a court to start taking bookings.</Text>
      ) : (
        courts.map((court) => (
          <View key={court.id} style={styles.card}>
            <Text accessibilityRole="header" style={styles.court}>{court.name}</Text>
            {court.bookings.length === 0 && <Text style={[styles.muted, styles.none]}>No bookings</Text>}
            {court.bookings.map((booking) => (
              <View key={booking.id} style={styles.booking}>
                <View style={styles.bookingText}>
                  <Text style={styles.time}>
                    {formatTime(booking.startsAt)} to {formatTime(booking.endsAt)}
                  </Text>
                  <Text style={styles.muted}>
                    {booking.playerName}, {formatRupees(booking.pricePaisa)}
                  </Text>
                </View>
                <Text style={[styles.status, booking.status === 'Confirmed' && styles.confirmed]}>
                  {booking.status === 'Confirmed' ? 'Confirmed' : 'Not paid yet'}
                </Text>
              </View>
            ))}
          </View>
        ))
      )}
    </>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 15 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  court: { color: colors.text, fontSize: 17, fontWeight: '700', padding: 16 },
  none: { paddingHorizontal: 16, paddingBottom: 16 },
  booking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  bookingText: { flex: 1, gap: 2 },
  time: { color: colors.text, fontSize: 16, fontWeight: '700' },
  status: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  confirmed: {
    backgroundColor: colors.ball,
    color: colors.pitchDark,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
});
