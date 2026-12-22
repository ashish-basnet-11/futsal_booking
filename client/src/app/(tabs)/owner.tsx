import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, Page, SecondaryButton } from '@/components/ui';
import { getOwnedVenues, type OwnedCourt, type User } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

export default function OwnerScreen() {
  return (
    <Page>
      <RequireLogin reason="Log in to list your futsal and see its bookings.">
        {(user) => <OwnedVenues key={user.id} user={user} />}
      </RequireLogin>
    </Page>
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
        <Txt variant="display">List your futsal</Txt>
        <Txt>Add your opening hours, courts and prices. Players can then book online.</Txt>
        <Button label="Add my futsal" onPress={() => router.push('/owner/venue')} />
      </View>
    );
  }

  return (
    <>
      {venues.map((venue) => (
        <View key={venue.id} style={styles.venue}>
          <View>
            <Txt variant="display">{venue.name}</Txt>
            <Txt color={colors.muted}>
              {venue.address}, open {formatTime(venue.opensAt)} to {formatTime(venue.closesAt)}
            </Txt>
          </View>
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
          <View>
            {venue.courts.length === 0 && <Txt>Players can&apos;t see this futsal until you add a court.</Txt>}
            {venue.courts.map((court) => (
              <View key={court.id} style={styles.court}>
                <View style={styles.courtText}>
                  <Txt variant="heading">{court.name}</Txt>
                  <Txt color={colors.muted}>{priceSummary(court)}</Txt>
                </View>
                <SecondaryButton
                  label="Edit"
                  onPress={() => router.push({ pathname: '/owner/court', params: { id: court.id } })}
                />
              </View>
            ))}
          </View>
          <View style={styles.actions}>
            <SecondaryButton
              label="Add a court"
              onPress={() => router.push({ pathname: '/owner/court', params: { venueId: venue.id } })}
            />
          </View>
        </View>
      ))}
      <View style={[styles.actions, styles.another]}>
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
  intro: { gap: 16, alignItems: 'flex-start' },
  venue: { gap: 20 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  another: { paddingTop: 20, borderTopWidth: 1, borderTopColor: colors.line },
  court: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  courtText: { flex: 1 },
});
