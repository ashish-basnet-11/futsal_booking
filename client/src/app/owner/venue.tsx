import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { RequireLogin } from '@/components/require-login';
import { TimeStepper } from '@/components/time-stepper';
import { Button, Column, ErrorNote, Field, Loading } from '@/components/ui';
import { addVenue, getOwnedVenues, updateVenue, type OwnedVenue } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';

/** Adds a futsal, or edits the one given as `?id=`. */
export default function VenueScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Column>
        <RequireLogin reason="Log in to list your futsal.">
          {(user) => (id ? <EditVenue key={id} id={id} userId={user.id} /> : <VenueForm />)}
        </RequireLogin>
      </Column>
    </ScrollView>
  );
}

function EditVenue({ id, userId }: { id: string; userId: string }) {
  const { data, error, reload } = useLoad(`owned|${userId}`, getOwnedVenues);
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const venue = data.find((v) => v.id === id);
  return venue ? <VenueForm venue={venue} /> : <ErrorNote message="Futsal not found." />;
}

function VenueForm({ venue }: { venue?: OwnedVenue }) {
  const router = useRouter();
  const { refresh } = useSession();
  const [name, setName] = useState(venue?.name ?? '');
  const [address, setAddress] = useState(venue?.address ?? '');
  const [opensAt, setOpensAt] = useState(venue?.opensAt ?? '06:00:00');
  const [closesAt, setClosesAt] = useState(venue?.closesAt ?? '21:00:00');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const details = { name, address, opensAt, closesAt };
      if (venue) {
        await updateVenue(venue.id, details);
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
    <View style={styles.form}>
      <Field label="Futsal name" value={name} onChangeText={setName} maxLength={100} />
      <Field label="Address" value={address} onChangeText={setAddress} maxLength={200} />
      <View style={styles.times}>
        <TimeStepper label="Opens" value={opensAt} onChange={setOpensAt} />
        <TimeStepper label="Closes" value={closesAt} onChange={setClosesAt} />
      </View>
      {error && <ErrorNote message={error} />}
      <Button label={saving ? 'Saving…' : venue ? 'Save changes' : 'Save and add a court'} busy={saving} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 16 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
