import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Column, ErrorNote, Loading } from '@/components/ui';
import { getVenues } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function VenuesScreen() {
  const { data: venues, error, reload } = useLoad('venues', getVenues);

  return (
    <ScrollView>
      <Column>
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : !venues ? (
          <Loading />
        ) : venues.length === 0 ? (
          <Text style={styles.muted}>No venues yet.</Text>
        ) : (
          venues.map((venue) => (
            <View key={venue.id} style={styles.card}>
              <View style={styles.venue}>
                <Text accessibilityRole="header" style={styles.venueName}>{venue.name}</Text>
                <Text style={styles.muted}>{venue.address}</Text>
                <Text style={styles.muted}>
                  Open {formatTime(venue.opensAt)} to {formatTime(venue.closesAt)}
                </Text>
              </View>
              {venue.courts.map((court) => (
                <Link key={court.id} href={{ pathname: '/court/[id]', params: { id: court.id } }} asChild>
                  <Pressable style={styles.court}>
                    <View style={styles.courtText}>
                      <Text style={styles.courtName}>{court.name}</Text>
                      <Text style={styles.muted}>Standard rate {formatRupees(court.basePricePaisa)} an hour</Text>
                    </View>
                    <Text style={styles.action}>See slots</Text>
                  </Pressable>
                </Link>
              ))}
            </View>
          ))
        )}
      </Column>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  venue: { padding: 16, gap: 4 },
  venueName: { color: colors.text, fontSize: 24, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 15 },
  court: {
    minHeight: 64,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  courtText: { flex: 1, gap: 2 },
  courtName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  action: { color: colors.pitch, fontSize: 16, fontWeight: '700' },
});
