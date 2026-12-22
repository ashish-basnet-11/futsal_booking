import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Button, Column, ErrorNote, Loading, SecondaryButton } from '@/components/ui';
import { getOwnedVenues, type OwnedCourt, type User } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function OwnerScreen() {
  return (
    <ScrollView>
      <Column>
        <RequireLogin reason="Log in to list your futsal and see its bookings.">
          {(user) => <OwnedVenues key={user.id} user={user} />}
        </RequireLogin>
      </Column>
    </ScrollView>
  );
}

function OwnedVenues({ user }: { user: User }) {
  const router = useRouter();
  const { data: venues, error, reload } = useLoad(`owned|${user.id}`, getOwnedVenues);

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!venues) return <Loading />;
  if (venues.length === 0) {
    return (
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.name}>List your futsal</Text>
        <Text style={styles.text}>Add your opening hours, courts and prices. Players can then book online.</Text>
        <Button label="Add my futsal" onPress={() => router.push('/owner/venue')} />
      </View>
    );
  }

  return (
    <>
      {venues.map((venue) => (
        <View key={venue.id} style={styles.card}>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.name}>{venue.name}</Text>
            <Text style={styles.muted}>{venue.address}</Text>
            <Text style={styles.muted}>
              Open {formatTime(venue.opensAt)} to {formatTime(venue.closesAt)}
            </Text>
            <View style={styles.actions}>
              <Button
                label="See bookings"
                onPress={() => router.push({ pathname: '/owner/schedule/[id]', params: { id: venue.id } })}
              />
              <SecondaryButton
                label="Edit details"
                onPress={() => router.push({ pathname: '/owner/venue', params: { id: venue.id } })}
              />
            </View>
          </View>
          {venue.courts.length === 0 && (
            <View style={[styles.section, styles.divider]}>
              <Text style={styles.text}>Players can&apos;t see this futsal until you add a court.</Text>
            </View>
          )}
          {venue.courts.map((court) => (
            <View key={court.id} style={[styles.section, styles.divider, styles.court]}>
              <View style={styles.courtText}>
                <Text style={styles.courtName}>{court.name}</Text>
                <Text style={styles.muted}>{priceSummary(court)}</Text>
              </View>
              <SecondaryButton
                label="Edit"
                onPress={() => router.push({ pathname: '/owner/court', params: { id: court.id } })}
              />
            </View>
          ))}
          <View style={[styles.section, styles.divider, styles.start]}>
            <SecondaryButton
              label="Add a court"
              onPress={() => router.push({ pathname: '/owner/court', params: { venueId: venue.id } })}
            />
          </View>
        </View>
      ))}
      <View style={styles.start}>
        <SecondaryButton label="Add another futsal" onPress={() => router.push('/owner/venue')} />
      </View>
    </>
  );
}

function priceSummary({ basePricePaisa, pricingRules }: OwnedCourt) {
  const special = pricingRules.length;
  const extra = special === 0 ? '' : `, ${special} special ${special === 1 ? 'price' : 'prices'}`;
  return `${formatRupees(basePricePaisa)} an hour${extra}`;
}

const styles = StyleSheet.create({
  intro: { gap: 12, alignItems: 'flex-start' },
  text: { color: colors.text, fontSize: 16, lineHeight: 22 },
  muted: { color: colors.muted, fontSize: 15 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  section: { padding: 16, gap: 4 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  start: { alignItems: 'flex-start' },
  name: { color: colors.text, fontSize: 24, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 },
  court: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  courtText: { flex: 1, gap: 2 },
  courtName: { color: colors.text, fontSize: 17, fontWeight: '700' },
});
