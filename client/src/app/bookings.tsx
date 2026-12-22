import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Column, ErrorNote, Loading } from '@/components/ui';
import { getMyBookings, type Booking, type User } from '@/lib/api';
import { formatCountdown, formatDate, formatRupees, formatTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function BookingsScreen() {
  const { user, loading, error, retry } = useSession();
  const router = useRouter();

  return (
    <ScrollView>
      <Column>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorNote message={error} onRetry={retry} />
        ) : user ? (
          <MyBookings key={user.id} user={user} />
        ) : (
          <View style={styles.signedOut}>
            <Text style={styles.detail}>Log in to see the slots you have booked.</Text>
            <Button label="Log in" onPress={() => router.push('/login')} />
          </View>
        )}
      </Column>
    </ScrollView>
  );
}

function MyBookings({ user }: { user: User }) {
  const { logout } = useSession();
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const { data: bookings, error, reload } = useLoad(`bookings|${user.id}`, getMyBookings);

  async function leave() {
    setLeaving(true);
    setLogoutError(null);
    try {
      await logout();
    } catch (e) {
      setLogoutError((e as Error).message);
      setLeaving(false);
    }
  }

  return (
    <>
      <View style={styles.account}>
        <View style={styles.accountText}>
          <Text style={styles.name}>{user.name}</Text>
          <Text style={styles.muted}>{user.email}</Text>
        </View>
        <Pressable accessibilityRole="button" disabled={leaving} onPress={leave} style={styles.logout}>
          <Text style={styles.logoutText}>{leaving ? 'Logging out…' : 'Log out'}</Text>
        </Pressable>
      </View>
      {logoutError && <ErrorNote message={logoutError} />}

      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : !bookings ? (
        <Loading />
      ) : bookings.length === 0 ? (
        <Text style={styles.muted}>No bookings yet. Choose a court to hold your first slot.</Text>
      ) : (
        bookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)
      )}
    </>
  );
}

function BookingCard({ booking }: { booking: Booking }) {
  const [now, setNow] = useState(() => Date.now());
  const holdEnds = booking.status === 'Held' && booking.holdExpiresAt ? Date.parse(booking.holdExpiresAt) : null;
  const holding = holdEnds !== null && holdEnds > now;

  useEffect(() => {
    if (!holding) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [holding]);

  const status = holding
    ? `Held for ${formatCountdown(holdEnds - now)}`
    : booking.status === 'Held' || booking.status === 'Expired'
      ? 'Hold expired'
      : booking.status;
  const active = holding || booking.status === 'Confirmed';

  return (
    <View style={[styles.card, active && styles.cardActive]}>
      <View style={styles.row}>
        <Text style={styles.time}>
          {formatTime(booking.startsAt)} to {formatTime(booking.endsAt)}
        </Text>
        <Text style={[styles.status, active && styles.statusActive]}>{status}</Text>
      </View>
      <Text style={styles.detail}>{formatDate(booking.startsAt)}</Text>
      <Text style={styles.muted}>
        {booking.courtName}, {booking.venueName}
      </Text>
      <Text style={styles.muted}>{formatRupees(booking.pricePaisa)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  signedOut: { gap: 16, alignItems: 'flex-start' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  accountText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 20, fontWeight: '800' },
  logout: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  logoutText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 15 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 4 },
  cardActive: { borderColor: colors.pitch, borderWidth: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  time: { color: colors.text, fontSize: 18, fontWeight: '800' },
  detail: { color: colors.text, fontSize: 16 },
  status: { color: colors.muted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  statusActive: { backgroundColor: colors.ball, color: colors.pitchDark, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
});
