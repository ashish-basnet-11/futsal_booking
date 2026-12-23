import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { BookingRequests } from '@/components/booking-requests';
import { Cover } from '@/components/photos';
import { RequireLogin } from '@/components/require-login';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Loading, Page, SecondaryButton, columns } from '@/components/ui';
import { getOwnedVenues, type OwnedCourt, type OwnedVenue, type User } from '@/lib/api';
import { formatRupees, formatTime } from '@/lib/format';
import { colors, useWide } from '@/lib/theme';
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
  const wide = useWide();
  const { data: venues, error, reload } = useLoad(`owned|${user.id}`, getOwnedVenues);

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!venues) return <Loading />;
  if (venues.length === 0) {
    return (
      <View style={styles.intro}>
        <Txt variant="display">List your futsal</Txt>
        <Txt>Add your opening hours, courts and prices. We check every futsal, then players can book it online.</Txt>
        <Button label="Add my futsal" onPress={() => router.push('/owner/venue')} />
      </View>
    );
  }

  return (
    <>
      <BookingRequests userId={user.id} />
      {venues.map((venue, i) => (
        <View key={venue.id} style={[styles.venue, wide && columns.row, wide && i > 0 && styles.another]}>
          <View style={[styles.venue, wide && columns.side]}>
            <View style={styles.title}>
              <Cover photoIds={venue.photoIds} />
              <View style={styles.courtText}>
                <Txt variant="display">{venue.name}</Txt>
                <Txt color={colors.muted}>
                  {venue.address}, open {formatTime(venue.opensAt)} to {formatTime(venue.closesAt)}
                </Txt>
              </View>
            </View>
            <Approval venue={venue} />
            <View style={styles.actions}>
              <Button
                label="See bookings"
                onPress={() => router.push({ pathname: '/owner/schedule/[id]', params: { id: venue.id } })}
              />
              <SecondaryButton
                label={venue.photoIds.length > 0 ? 'Edit details' : 'Edit and add photos'}
                onPress={() => router.push({ pathname: '/owner/venue', params: { id: venue.id } })}
              />
            </View>
          </View>
          <View style={[styles.venue, wide && columns.main]}>
            <View>
              {venue.courts.length === 0 && <Txt>Add a court, so players have something to book.</Txt>}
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
        </View>
      ))}
      <View style={[styles.actions, styles.another]}>
        <SecondaryButton label="Add another futsal" onPress={() => router.push('/owner/venue')} />
      </View>
    </>
  );
}

/** Says why players can't see the futsal, and what happens next. Nothing to say once it's approved. */
function Approval({ venue }: { venue: OwnedVenue }) {
  if (venue.status === 'Approved') return null;
  const { title, next } = {
    Pending: {
      title: 'Waiting for approval',
      next: `We’ll contact you${venue.contactPhone ? ` on ${venue.contactPhone}` : ''} to check that this is your futsal. Players can’t see it until then.`,
    },
    Rejected: { title: 'Not approved', next: 'Edit the details to send it for another check.' },
    Suspended: { title: 'Suspended', next: 'Players can’t make new bookings. The bookings you already have still count.' },
  }[venue.status];
  return (
    <View style={[styles.approval, venue.status !== 'Pending' && styles.problem]}>
      <Txt variant="heading">{title}</Txt>
      {venue.statusReason && <Txt>{venue.statusReason}</Txt>}
      <Txt>{next}</Txt>
    </View>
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
  title: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  approval: { gap: 4, padding: 16, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.chalk },
  problem: { borderColor: colors.dangerPage, backgroundColor: colors.dangerPage },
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
