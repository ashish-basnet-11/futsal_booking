import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Column, ErrorNote, Loading } from '@/components/ui';
import { getMyBookings, type Booking } from '@/lib/api';
import { formatCountdown, formatDate, formatRupees, formatTime } from '@/lib/format';
import { PLAYERS, usePlayer } from '@/lib/player';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function BookingsScreen() {
  const { player, setPlayer } = usePlayer();
  const { data: bookings, error, reload } = useLoad(`bookings|${player.id}`, (signal) =>
    getMyBookings(player.id, signal),
  );

  return (
    <ScrollView>
      <Column>
        <View style={styles.players}>
          <Text style={styles.muted}>Testing as</Text>
          {PLAYERS.map((p) => {
            const active = p.id === player.id;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                aria-pressed={active}
                onPress={() => setPlayer(p)}
                style={[styles.player, active && styles.playerActive]}>
                <Text style={[styles.playerText, active && styles.playerTextActive]}>{p.name}</Text>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : !bookings ? (
          <Loading />
        ) : bookings.length === 0 ? (
          <Text style={styles.muted}>No bookings yet. Choose a court to hold your first slot.</Text>
        ) : (
          bookings.map((booking) => <BookingCard key={booking.id} booking={booking} />)
        )}
      </Column>
    </ScrollView>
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
  players: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  player: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  playerActive: { backgroundColor: colors.pitch, borderColor: colors.pitch },
  playerText: { color: colors.text, fontSize: 15 },
  playerTextActive: { color: '#FFFFFF', fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 15 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 4 },
  cardActive: { borderColor: colors.pitch, borderWidth: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  time: { color: colors.text, fontSize: 18, fontWeight: '800' },
  detail: { color: colors.text, fontSize: 16 },
  status: { color: colors.muted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  statusActive: { backgroundColor: colors.ball, color: colors.pitchDark, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
});
