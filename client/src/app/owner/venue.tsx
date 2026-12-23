import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PhotoEditor } from '@/components/photo-editor';
import { PlacePicker } from '@/components/place-picker';
import { RequireLogin } from '@/components/require-login';
import { TimeStepper } from '@/components/time-stepper';
import { Txt } from '@/components/txt';
import { Button, ErrorNote, Field, Loading, Page, columns } from '@/components/ui';
import { addVenue, getOwnedVenues, updateVenue, type FoundPlace, type OwnedVenue } from '@/lib/api';
import { placeOf } from '@/lib/futsals';
import { useSession } from '@/lib/session';
import { colors, useWide } from '@/lib/theme';
import { useLoad } from '@/lib/use-load';

/** Adds a futsal, or edits the one given as `?id=`. */
export default function VenueScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const wide = useWide();
  return (
    <Page narrow={!wide}>
      <Txt variant="display">{id ? 'Edit futsal' : 'List your futsal'}</Txt>
      <RequireLogin reason="Log in to list your futsal.">
        {(user) => (id ? <EditVenue key={id} id={id} userId={user.id} /> : <VenueForm />)}
      </RequireLogin>
    </Page>
  );
}

function EditVenue({ id, userId }: { id: string; userId: string }) {
  const { data, error, reload } = useLoad(`owned|${userId}`, getOwnedVenues);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const venue = data.find((v) => v.id === id);
  if (!venue) return <ErrorNote message="Futsal not found." />;
  return (
    <>
      <PhotoEditor venue={venue} />
      <VenueForm venue={venue} />
    </>
  );
}

function VenueForm({ venue }: { venue?: OwnedVenue }) {
  const router = useRouter();
  const { refresh } = useSession();
  const wide = useWide();
  const [name, setName] = useState(venue?.name ?? '');
  const [address, setAddress] = useState(venue?.address ?? '');
  const [contactPhone, setContactPhone] = useState(venue?.contactPhone ?? '');
  const [place, setPlace] = useState(venue ? placeOf(venue) : null);
  const [opensAt, setOpensAt] = useState(venue?.opensAt ?? '06:00:00');
  const [closesAt, setClosesAt] = useState(venue?.closesAt ?? '21:00:00');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Saves typing, but never replaces something the owner wrote. */
  function fillIn(found: FoundPlace) {
    if (found.isVenue) setName((typed) => typed || found.name);
    // An area or landmark is part of the address itself.
    const address = [!found.isVenue && found.name, found.address].filter(Boolean).join(', ');
    setAddress((typed) => typed || address);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const details = {
        name,
        address,
        contactPhone,
        latitude: place?.latitude ?? null,
        longitude: place?.longitude ?? null,
        opensAt,
        closesAt,
      };
      if (venue) {
        await updateVenue(venue.id, { ...details, revision: venue.revision });
        router.dismissTo('/owner');
      } else {
        const { id } = await addVenue(details);
        await refresh(); // Listing a futsal turns a player into an owner.
        router.replace({ pathname: '/owner/court', params: { venueId: id } }); // A futsal needs a court next.
      }
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <View style={[styles.form, wide && columns.row, wide && styles.stretch]}>
      <View style={wide && columns.main}>
        <PlacePicker place={place} onChange={setPlace} onFound={fillIn} optional />
      </View>
      <View style={[styles.form, wide && columns.side]}>
        <Field label="Futsal name" value={name} onChangeText={setName} maxLength={100} />
        <Field label="Address" value={address} onChangeText={setAddress} maxLength={200} />
        <View style={styles.phone}>
          <Field
            label="Phone number"
            value={contactPhone}
            onChangeText={setContactPhone}
            inputMode="tel"
            autoComplete="tel"
            maxLength={20}
          />
          <Txt variant="small" color={colors.muted}>We use it to check that this is your futsal. Players don’t see it.</Txt>
        </View>
        <View style={styles.times}>
          <TimeStepper label="Opens" value={opensAt} onChange={setOpensAt} />
          <TimeStepper label="Closes" value={closesAt} onChange={setClosesAt} />
        </View>
        {venue?.status === 'Approved' && (
          <Txt>
            Changing the name or address, or moving the pin more than 200 m, hides your futsal from players until we
            approve it again.
          </Txt>
        )}
        {error && <ErrorNote message={error} />}
        <Button label={saving ? 'Saving…' : venue ? 'Save changes' : 'Save and add a court'} busy={saving} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  stretch: { alignItems: 'stretch' }, // The map grows to the height of the fields.
  phone: { gap: 6 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
